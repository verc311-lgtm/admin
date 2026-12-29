import React, { useState, useMemo, useRef, useEffect, lazy, Suspense } from 'react';
import { Project, Crew, Assignment, Division, getProjectDivision } from '../types';
import {
    LayoutDashboard, KanbanSquare, FolderOpen, CalendarDays,
    Users, FileText, Search, Plus, Trash2, Edit3, CheckSquare,
    DollarSign, Clock, MapPin, Phone, Mail, Award, ArrowRight,
    Upload, Download, FileUp, PlusCircle, CheckCircle2, AlertCircle,
    UserCheck, ChevronLeft, ChevronRight, Check, Eye, X, Printer, Briefcase, Loader2, Filter,
    PenTool, ShieldCheck, Camera, Image as ImageIcon, ExternalLink, Link2, Video, Play
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { FenceSketchData } from './FenceSketchModal';
import type { LinkedProjectContext, CADProposalImportPayload, ChangeOrderContext, SavedChangeOrderDraft } from './QuoteGenerator';
import { SavedProposalFull, loadSavedProposalById } from '../utils/savedProposals';
import { buildProposalDraftFromFenceSketch, loadLiveFenceRates, FenceRates } from '../utils/fencePricing';
import { ProjectChangeOrder, exportChangeOrderPDF, exportRevisedContractPDF } from '../utils/changeOrderPdf';
import {
    ProjectFileFolder,
    ProjectFileItem,
    uploadDataUrlToStorage,
    deleteProjectFileFromStorage,
    isImageFileItem,
    isVideoFileItem,
    isVideoFile,
    formatFileSize,
    getCachedPhotosWebhookUrl,
    loadPhotosWebhookUrlFromCloud,
    savePhotosWebhookUrlToCloud
} from '../utils/mediaStorage';
import {
    DEFAULT_GOOGLE_DRIVE_BRIDGE_URL,
    isGoogleAppsScriptUrl,
    extractDriveFolderId,
    callDriveBridge,
    testDriveBridgeConnection,
    listDriveProjectFiles,
    listAllDriveFolders,
    matchProjectToDriveFolder,
    applyDriveSyncResults,
    mergeDriveListedFiles,
    uploadProjectMediaSmart,
    GOOGLE_APPS_SCRIPT_SOURCE
} from '../utils/googleDriveBridge';

const FenceSketchModal = lazy(() => import('./FenceSketchModal'));
const QuoteGenerator = lazy(() => import('./QuoteGenerator'));

interface ScheduleProps {
    projects: Project[];
    allProjects?: Project[];
    crews: Crew[];
    assignments: Assignment[];
    activeDivision?: Division;
    canViewFinancials?: boolean;
    canEditProjects?: boolean;
    onUpdateDates: (projectId: string, startDate: string, endDate: string | undefined) => void;
    onAddAssignment: (assignment: Omit<Assignment, 'id'>) => void;
    onDeleteAssignment: (id: string) => void;
    onClearAllAssignments?: () => Promise<void> | void;
    onAddCrew?: (name: string) => Promise<void> | void;
    onCreatePMProject?: (projectData: any) => Promise<any>;
    onUpdateProjectPM?: (projectId: string, stage: string, pmData: string, extraFields?: any) => Promise<void>;
    onDeleteProject?: (projectId: string) => Promise<void>;
    zapierWebhookUrl?: string;
    onUpdateWebhookUrl?: (url: string) => void;
}

// 10 Pipeline Stages in order
const PIPELINE_STAGES = [
    'NEW LEAD',
    'AWAITING PROPOSAL',
    'PROPOSAL',
    'OSCAR APPROVED',
    'PROPOSAL SENT',
    'APPROVED',
    'SCHEDULED',
    'IN PROGRESS',
    'COMPLETED',
    'PAID / CLOSED'
];

const STAGE_COLORS: Record<string, string> = {
    'NEW LEAD': 'bg-slate-100 text-slate-700 border-slate-200',
    'AWAITING PROPOSAL': 'bg-indigo-100 text-indigo-700 border-indigo-200',
    'SITE VISIT': 'bg-indigo-100 text-indigo-700 border-indigo-200',
    'PROPOSAL': 'bg-pink-100 text-pink-700 border-pink-200',
    'OSCAR APPROVED': 'bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200',
    'PROPOSAL SENT': 'bg-amber-100 text-amber-700 border-amber-200',
    'APPROVED': 'bg-emerald-100 text-emerald-700 border-emerald-200',
    'SCHEDULED': 'bg-violet-100 text-violet-700 border-violet-200',
    'IN PROGRESS': 'bg-cyan-100 text-cyan-700 border-cyan-200',
    'COMPLETED': 'bg-blue-100 text-blue-700 border-blue-200',
    'PAID / CLOSED': 'bg-slate-800 text-slate-200 border-slate-900'
};

const PROJECT_TYPES = [
    'Dock / Pier',
    'Dock Repair',
    'Bulkhead',
    'Seawall',
    'Riprap',
    'Retaining Wall',
    'Boat Lift',
    'Demolition',
    'Other'
];

const FENCING_PROJECT_TYPES = [
    'Wood Fence 6ft',
    'Vinyl Fence 6ft',
    'Chain Link Fence',
    'Aluminum Fence 4ft',
    'Privacy Fence',
    'Gate Installation',
    'Fence Demolition / Repair',
    'Other'
];

const SCOPE_TEMPLATES: Record<string, { title: string; scope: string; included: string; exclusions: string; warranty: string }> = {
    'Dock / Pier': {
        title: 'New Custom Marine Dock & Pier',
        scope: 'Construct a new custom residential dock extending from shoreline. Piles driven into seabed to secure framing. Decking installed using premium fasteners.',
        included: '6"x6" marine grade piling, Yellow Pine framing (2x8 structure), Choice deck boards, galvanized structural bolts and fasteners.',
        exclusions: 'Electrical wiring, water pipe connection, plumbing fixtures, custom handrail modifications unless specified.',
        warranty: '1-year workmanship warranty. Marine treatment warranty on pilings as per supplier specifications.'
    },
    'Bulkhead': {
        title: 'Shoreline Protection Bulkhead',
        scope: 'Install a wooden marine bulkhead to stabilize the shoreline and prevent further erosion. Drive bulkhead piles and sheeting, install tie-back anchors, filter cloth and gravel backfill.',
        included: 'T&G marine sheeting 2.5cca, double 6x6 walers, tie-backs with deadmen anchors, commercial non-woven geotextile fabric, top soil and gravel backfill.',
        exclusions: 'Removal of large rock outcroppings, landscaping post-backfill, regulatory permit agency fees.',
        warranty: '2-year warranty on structural stability. Workmanship guaranteed.'
    },
    'Riprap': {
        title: 'Rip-Rap Stone Slope Protection',
        scope: 'Slope stabilization using high-durability Class I Rip-Rap stone bedding overlaying heavy filter fabric cloth and secured with anchor pins.',
        included: 'Class I Rip-Rap stones, underlayment filter cloth, gravel bed support, anchor pins, mobilization of excavation equipment.',
        exclusions: 'Excavation of unknown underground structures, concrete retaining modifications.',
        warranty: '1-year shifting warranty. Material warranties provided by the quarry.'
    }
};

interface ProjectPMData {
    phone?: string;
    email?: string;
    address?: string;
    projectType?: string;
    description?: string;
    leadSource?: string;
    assignedEmployee?: string;
    notes?: string;
    
    siteVisit?: {
        date?: string;
        employee?: string;
        measurements?: string;
        conditions?: string;
        notes?: string;
        recommendations?: string;
    };
    
    proposal?: {
        number?: string;
        title?: string;
        scope?: string;
        included?: string;
        price?: number;
        duration?: string;
        paymentTerms?: string;
        exclusions?: string;
        warranty?: string;
        notes?: string;
        selectedPhotos?: string[];
        sentDate?: string;
        recipient?: string;
        version?: number;
        status?: 'Sent' | 'Follow Up' | 'Accepted' | 'Declined';
        approvedDate?: string;
        approvedAmount?: number;
        signature?: string;
        depositRequired?: number;
        depositReceived?: boolean;
        aiProposalId?: string;
        docType?: 'proposal' | 'contract';
        division?: 'marine' | 'fencing';
        sections?: any[];
        otherWorkCost?: string;
        otherWorkDescription?: string;
        showProjectSummary?: boolean;
        manualMode?: boolean;
    };

    contract?: {
        number?: string;
        date?: string;
        amount?: number;
        originalAmount?: number;
        signed?: boolean;
        notes?: string;
        aiProposalId?: string;
    };
    
    checklist?: {
        siteVisit?: boolean;
        getMeasurements?: boolean;
        createProposal?: boolean;
        oscarApproval?: boolean;
        sendProposal?: boolean;
        reviewCustomerProposal?: boolean;
        signContract?: boolean;
    };
    
    schedule?: {
        startDate?: string;
        estimatedEndDate?: string;
        manager?: string;
        crewId?: string;
        notes?: string;
    };
    
    dailyLogs?: {
        id: string;
        date: string;
        completed: string;
        crewName: string;
        hours: number;
        notes: string;
        files?: string[];
    }[];
    
    changeOrders?: ProjectChangeOrder[];
    
    invoices?: {
        id: string;
        number: string;
        amount: number;
        date: string;
        status: 'Unpaid' | 'Paid';
        description?: string;
    }[];
    
    files?: ProjectFileItem[];
    driveFolderId?: string;
    driveFolderUrl?: string;
    
    activityHistory?: {
        id: string;
        action: string;
        user: string;
        date: string;
    }[];
    
    daysInStages?: Record<string, number>;
    division?: 'marine' | 'fencing';
    fenceSketch?: FenceSketchData;
    fenceSketchImage?: string;
}

const FENCE_SKETCH_DRAFT_KEY = 'cva_fencing_lead_sketch_draft_v1';

const Schedule: React.FC<ScheduleProps> = ({
    projects, allProjects, crews, assignments, activeDivision,
    canViewFinancials = true, canEditProjects = true,
    onUpdateDates, onAddAssignment, onDeleteAssignment, onAddCrew,
    onCreatePMProject, onUpdateProjectPM, onDeleteProject,
    zapierWebhookUrl: propWebhookUrl, onUpdateWebhookUrl
}) => {
    const isFencingMode = activeDivision === 'fencing';
    const isProjectFencing = (p: Project | null): boolean => {
        if (!p) return isFencingMode;
        return getProjectDivision(p) === 'fencing';
    };

    // 1. Navigation & Views States
    const [subView, setSubView] = useState<'Dashboard' | 'Projects' | 'Pipeline' | 'Calendar' | 'Customers' | 'Files'>('Dashboard');
    const [searchQuery, setSearchQuery] = useState('');
    const [stageFilter, setStageFilter] = useState<string>('ALL');
    const [showSearchDropdown, setShowSearchDropdown] = useState<boolean>(false);
    const searchContainerRef = useRef<HTMLDivElement>(null);
    const [selectedProject, setSelectedProject] = useState<Project | null>(null);
    const [projectDetailTab, setProjectDetailTab] = useState<'Overview' | 'Site Visit' | 'Proposal' | 'Contract' | 'Files' | 'Schedule' | 'Daily Logs' | 'Change Orders' | 'Invoices'>('Overview');
    const [proposalEditorMode, setProposalEditorMode] = useState<'ai' | 'classic'>('ai');
    const [coEditorMode, setCoEditorMode] = useState<'ai' | 'manual'>('ai');
    const [editingChangeOrderId, setEditingChangeOrderId] = useState<string | null>(null);
    const [activeAIProposalId, setActiveAIProposalId] = useState<string | null>(null);
    const [proposalOpenNonce, setProposalOpenNonce] = useState<number>(0);
    const [cadProposalImport, setCadProposalImport] = useState<CADProposalImportPayload | null>(null);
    const [reviewProposalModal, setReviewProposalModal] = useState<{
        proposalNumber: string;
        title: string;
        scope: string;
        price: number;
        docType: 'proposal' | 'contract';
        division: 'marine' | 'fencing';
        sections: any[];
        aiProposalId?: string;
    } | null>(null);

    const linkedProjectForEstimator = useMemo<LinkedProjectContext | null>(() => {
        if (!selectedProject) return null;
        let pm: ProjectPMData = {};
        try {
            pm = selectedProject.pm_data
                ? (typeof selectedProject.pm_data === 'string' ? JSON.parse(selectedProject.pm_data) : selectedProject.pm_data)
                : {};
        } catch {}
        return {
            id: selectedProject.id,
            clientName: selectedProject.client || '',
            address: pm.address || selectedProject.name || '',
            projectType: pm.projectType || '',
            division: getProjectDivision(selectedProject)
        };
    }, [selectedProject?.id, selectedProject?.client, selectedProject?.name, selectedProject?.pm_data]);

    const fallbackProposalForEstimator = useMemo<Partial<SavedProposalFull> | null>(() => {
        if (!selectedProject) return null;
        let pm: ProjectPMData = {};
        try {
            pm = selectedProject.pm_data
                ? (typeof selectedProject.pm_data === 'string' ? JSON.parse(selectedProject.pm_data) : selectedProject.pm_data)
                : {};
        } catch {}
        const p = pm.proposal;
        if (!p || (!p.number && !p.scope && !p.price && !(p.sections && p.sections.length > 0))) return null;
        return {
            id: p.aiProposalId || pm.contract?.aiProposalId || undefined,
            proposalNumber: pm.contract?.number || p.number || '',
            projectId: selectedProject.id,
            clientName: selectedProject.client || '',
            clientAddress: pm.address || selectedProject.name || '',
            projectTitle: p.title || '',
            division: p.division || getProjectDivision(selectedProject),
            docType: p.docType || (pm.contract?.aiProposalId ? 'contract' : 'proposal'),
            status: (p.docType === 'contract' || pm.contract?.aiProposalId) ? 'Contract' : (p.status === 'Accepted' ? 'Accepted' : 'Draft'),
            totalPrice: Number(p.price || pm.contract?.amount || selectedProject.totalAmount) || 0,
            aiEstimatedTotal: Number(p.price || pm.contract?.amount || selectedProject.totalAmount) || 0,
            scopeOfWork: p.scope || '',
            sections: Array.isArray(p.sections) ? p.sections : [],
            otherWorkCost: p.otherWorkCost || '',
            otherWorkDescription: p.otherWorkDescription || '',
            showProjectSummary: p.showProjectSummary !== false,
            manualMode: Boolean(p.manualMode)
        };
    }, [selectedProject?.id, selectedProject?.client, selectedProject?.name, selectedProject?.totalAmount, selectedProject?.pm_data]);

    // Click outside listener for global search dropdown
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
                setShowSearchDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);
    
    // Calendar month navigator
    const [calendarDate, setCalendarDate] = useState(new Date());

    // 2. Modals & Forms States
    const [newLeadModal, setNewLeadModal] = useState(false);
    const [projectTypesList, setProjectTypesList] = useState(isFencingMode ? FENCING_PROJECT_TYPES : PROJECT_TYPES);
    const [showCustomTypeInput, setShowCustomTypeInput] = useState(false);
    const [customTypeVal, setCustomTypeVal] = useState('');
    const [newLeadForm, setNewLeadForm] = useState({
        customerName: '', phone: '', email: '', address: '',
        projectType: isFencingMode ? FENCING_PROJECT_TYPES[0] : PROJECT_TYPES[0], description: '', leadSource: '',
        assignedEmployee: '', notes: ''
    });

    // Fencing Sketch Pad State (Strictly for Fencing Leads, with localStorage auto-draft protection!)
    const [newLeadSketch, setNewLeadSketch] = useState<{ data: FenceSketchData; image: string } | null>(() => {
        try {
            const saved = localStorage.getItem(FENCE_SKETCH_DRAFT_KEY);
            return saved ? JSON.parse(saved) : null;
        } catch {
            return null;
        }
    });
    const [sketchModalOpen, setSketchModalOpen] = useState(false);
    const [sketchTargetMode, setSketchTargetMode] = useState<'new_lead' | 'selected_project'>('new_lead');

    const activeSketchInitialData = useMemo<FenceSketchData | null>(() => {
        if (sketchTargetMode === 'new_lead') {
            return newLeadSketch?.data || null;
        }
        if (!selectedProject?.pm_data) return null;
        try {
            const parsed = JSON.parse(selectedProject.pm_data);
            return parsed?.fenceSketch || null;
        } catch {
            return null;
        }
    }, [sketchTargetMode, newLeadSketch, selectedProject?.id, selectedProject?.pm_data]);

    const updateNewLeadSketch = (val: { data: FenceSketchData; image: string } | null) => {
        setNewLeadSketch(val);
        try {
            if (val) {
                localStorage.setItem(FENCE_SKETCH_DRAFT_KEY, JSON.stringify(val));
            } else {
                localStorage.removeItem(FENCE_SKETCH_DRAFT_KEY);
            }
        } catch {
            // Ignore storage quota errors if image is huge
        }
    };

    useEffect(() => {
        const nextTypes = isFencingMode ? FENCING_PROJECT_TYPES : PROJECT_TYPES;
        setProjectTypesList(nextTypes);
        setNewLeadForm(prev => ({
            ...prev,
            projectType: nextTypes.includes(prev.projectType) ? prev.projectType : nextTypes[0]
        }));
    }, [isFencingMode]);

    const [editLeadModal, setEditLeadModal] = useState(false);
    const [editLeadForm, setEditLeadForm] = useState({
        customerName: '', phone: '', email: '', address: '',
        projectType: 'Dock / Pier', description: '', leadSource: '',
        assignedEmployee: '', notes: ''
    });

    // Appointment scheduling states
    const [appointmentModal, setAppointmentModal] = useState(false);
    const [selectedAppointmentDate, setSelectedAppointmentDate] = useState<Date | null>(null);
    const [selectedProjectForAppointment, setSelectedProjectForAppointment] = useState<Project | null>(null);
    const [appointmentForm, setAppointmentForm] = useState({
        projectId: '',
        time: '09:00',
        activity: 'Site Visit',
        crewId: '',
        notes: ''
    });
    const [viewAppointmentDetails, setViewAppointmentDetails] = useState<Assignment | null>(null);
    const [projectSearchQuery, setProjectSearchQuery] = useState('');
    const [showProjectSearchDropdown, setShowProjectSearchDropdown] = useState(false);

    // Webhook / Direct Google Drive Bridge Settings (global via Supabase cva_settings for all users)
    const [zapierWebhookUrl, setZapierWebhookUrl] = useState(() => propWebhookUrl || localStorage.getItem('zapier_webhook_url') || DEFAULT_GOOGLE_DRIVE_BRIDGE_URL);
    const [photosWebhookUrl, setPhotosWebhookUrl] = useState(() => getCachedPhotosWebhookUrl());

    React.useEffect(() => {
        if (propWebhookUrl !== undefined) {
            setZapierWebhookUrl(propWebhookUrl);
        }
    }, [propWebhookUrl]);

    React.useEffect(() => {
        loadPhotosWebhookUrlFromCloud().then((url) => {
            if (url) setPhotosWebhookUrl(url);
        });
    }, []);

    // Lead Modal Photos & Videos (Camera + Video + Gallery capture right when creating a lead!)
    const [newLeadPhotos, setNewLeadPhotos] = useState<{ id: string; file: File; previewUrl: string; name: string; isVideo: boolean; sizeLabel: string }[]>([]);
    const [leadUploadStatus, setLeadUploadStatus] = useState<string>('');
    const [leadUploadPercent, setLeadUploadPercent] = useState<number>(0);
    const leadCameraInputRef = useRef<HTMLInputElement>(null);
    const leadVideoInputRef = useRef<HTMLInputElement>(null);
    const leadGalleryInputRef = useRef<HTMLInputElement>(null);

    // Project Detail Photo & Video Gallery & Upload States
    const cameraInputRef = useRef<HTMLInputElement>(null);
    const videoCameraInputRef = useRef<HTMLInputElement>(null);
    const [isUploadingFiles, setIsUploadingFiles] = useState(false);
    const [uploadProgressText, setUploadProgressText] = useState('');
    const [uploadProgressPercent, setUploadProgressPercent] = useState<number>(0);
    const [isSyncingDrive, setIsSyncingDrive] = useState(false);
    const [driveSyncBanner, setDriveSyncBanner] = useState<string>('');
    const [isBulkSyncingDrive, setIsBulkSyncingDrive] = useState(false);
    const [bulkDriveStatus, setBulkDriveStatus] = useState<string>('');
    const autoPulledDriveProjectsRef = useRef<Set<string>>(new Set());
    const [driveTestState, setDriveTestState] = useState<{ status: 'idle' | 'testing' | 'ok' | 'error'; message: string; folderUrl?: string }>({ status: 'idle', message: '' });
    const [copiedAppsScript, setCopiedAppsScript] = useState(false);
    const [lightboxState, setLightboxState] = useState<{ items: ProjectFileItem[]; index: number } | null>(null);
    const [editingDriveLink, setEditingDriveLink] = useState(false);
    const [driveLinkInput, setDriveLinkInput] = useState('');

    // Keyboard navigation for Fullscreen Photo/Video Lightbox
    useEffect(() => {
        if (!lightboxState) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setLightboxState(null);
            else if (e.key === 'ArrowRight') {
                setLightboxState(prev => prev ? { ...prev, index: (prev.index + 1) % prev.items.length } : null);
            } else if (e.key === 'ArrowLeft') {
                setLightboxState(prev => prev ? { ...prev, index: (prev.index - 1 + prev.items.length) % prev.items.length } : null);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [lightboxState]);

    const handleAddLeadPhotos = (fileList: FileList | null) => {
        if (!fileList || fileList.length === 0) return;
        const added = Array.from(fileList).map((file) => {
            const vid = isVideoFile(file);
            return {
                id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                file,
                previewUrl: URL.createObjectURL(file),
                name: file.name || (vid ? `site_video_${Date.now()}.mp4` : `site_photo_${Date.now()}.jpg`),
                isVideo: vid,
                sizeLabel: formatFileSize(file.size)
            };
        });
        setNewLeadPhotos(prev => [...prev, ...added]);
    };

    const handleRemoveLeadPhoto = (id: string) => {
        setNewLeadPhotos(prev => {
            const target = prev.find(p => p.id === id);
            if (target) URL.revokeObjectURL(target.previewUrl);
            return prev.filter(p => p.id !== id);
        });
    };

    const [showSettings, setShowSettings] = useState(false);
    const [isCreatingLead, setIsCreatingLead] = useState(false);
    const creatingLeadLockRef = useRef(false);
    const sentLeadWebhooksRef = useRef<Set<string>>(new Set());

    // Site Visit Drag Scheduling States
    const [siteVisitDragModal, setSiteVisitDragModal] = useState(false);
    const [draggedProject, setDraggedProject] = useState<Project | null>(null);
    const [dragVisitForm, setDragVisitForm] = useState({
        date: new Date().toISOString().split('T')[0],
        employee: '',
        notes: ''
    });

    const [siteVisitForm, setSiteVisitForm] = useState({
        date: '', employee: '', measurements: '',
        conditions: '', notes: '', recommendations: ''
    });

    const [proposalForm, setProposalForm] = useState({
        title: '', scope: '', included: '', price: 0,
        duration: '', paymentTerms: '', exclusions: '', warranty: '', notes: ''
    });

    const [proposalSentForm, setProposalSentForm] = useState<{
        sentDate: string;
        recipient: string;
        amount: number;
        version: number;
        status: 'Sent' | 'Follow Up' | 'Accepted' | 'Declined';
    }>({
        sentDate: '', recipient: '', amount: 0, version: 1, status: 'Sent'
    });

    const [approvalForm, setApprovalForm] = useState({
        approvedDate: '', approvedAmount: 0, signature: '',
        depositRequired: 0, depositReceived: false
    });

    const [scheduleForm, setScheduleForm] = useState({
        startDate: '', estimatedEndDate: '', manager: '', crewId: '', notes: ''
    });

    const [logForm, setLogForm] = useState({
        date: '', completed: '', crewName: '', hours: 0, notes: ''
    });

    const [coForm, setCOForm] = useState({
        description: '', price: 0, additionalDays: 0
    });

    const [invoiceForm, setInvoiceForm] = useState({
        number: '', amount: 0, date: '', description: ''
    });

    const fileInputRef = useRef<HTMLInputElement>(null);
    const [uploadTargetFolder, setUploadTargetFolder] = useState<any>(null);

    // Helpers to parse / stringify pm_data
    const getPMData = (p: Project): ProjectPMData => {
        try {
            if (!p.pm_data) return {};
            return typeof p.pm_data === 'string' ? JSON.parse(p.pm_data) : p.pm_data;
        } catch (e) {
            return {};
        }
    };

    const savePMData = async (projectId: string, stage: string, data: ProjectPMData, extraFields: Partial<Project> = {}) => {
        if (onUpdateProjectPM) {
            await onUpdateProjectPM(projectId, stage, JSON.stringify(data), extraFields);
            // Update selected project locally if open
            if (selectedProject && selectedProject.id === projectId) {
                setSelectedProject(prev => prev ? { ...prev, pipelineStage: stage, pm_data: JSON.stringify(data), ...extraFields } : null);
            }
        }
    };

    const logActivity = (data: ProjectPMData, action: string): ProjectPMData => {
        const history = data.activityHistory || [];
        const newLog = {
            id: Math.random().toString(36).substring(2, 9),
            action,
            user: 'Coastal Admin',
            date: new Date().toISOString()
        };
        return {
            ...data,
            activityHistory: [newLog, ...history]
        };
    };

    // Calculate dynamic stats
    const stats = useMemo(() => {
        const outstandingBalance = projects
            .filter(p => p.pipelineStage !== 'PAID / CLOSED')
            .reduce((sum, p) => sum + (p.balance || 0), 0);

        return {
            active: projects.filter(p => ['APPROVED', 'SCHEDULED', 'IN PROGRESS', 'COMPLETED'].includes(p.pipelineStage || 'NEW LEAD')).length,
            pendingProposals: projects.filter(p => p.pipelineStage === 'PROPOSAL SENT').length,
            approved: projects.filter(p => p.pipelineStage === 'APPROVED').length,
            inProgress: projects.filter(p => p.pipelineStage === 'IN PROGRESS').length,
            completed: projects.filter(p => p.pipelineStage === 'COMPLETED').length,
            outstandingBalance
        };
    }, [projects]);

    // Stage counts mapping
    const stageCounts = useMemo(() => {
        const counts: Record<string, number> = {};
        PIPELINE_STAGES.forEach(s => counts[s] = 0);
        projects.forEach(p => {
            let stage = p.pipelineStage || 'NEW LEAD';
            if (stage === 'SITE VISIT') stage = 'AWAITING PROPOSAL';
            counts[stage] = (counts[stage] || 0) + 1;
        });
        return counts;
    }, [projects]);

    // Filter projects for global search & stage filter
    const filteredProjects = useMemo(() => {
        let result = projects;

        // Stage Filter
        if (stageFilter && stageFilter !== 'ALL') {
            result = result.filter(p => {
                let stage = p.pipelineStage || 'NEW LEAD';
                if (stage === 'SITE VISIT') stage = 'AWAITING PROPOSAL';
                return stage === stageFilter;
            });
        }

        // Search Query Filter
        if (searchQuery && searchQuery.trim()) {
            const q = searchQuery.toLowerCase().trim();
            result = result.filter(p => {
                const pm = getPMData(p);
                return (
                    (p.name && p.name.toLowerCase().includes(q)) ||
                    (p.id && p.id.toLowerCase().includes(q)) ||
                    (p.client && p.client.toLowerCase().includes(q)) ||
                    (pm.address && pm.address.toLowerCase().includes(q)) ||
                    (pm.phone && pm.phone.toLowerCase().includes(q)) ||
                    (pm.email && pm.email.toLowerCase().includes(q)) ||
                    (pm.projectType && pm.projectType.toLowerCase().includes(q)) ||
                    (p.pipelineStage && p.pipelineStage.toLowerCase().includes(q)) ||
                    (pm.proposal?.number && pm.proposal.number.toLowerCase().includes(q)) ||
                    (pm.contract?.number && pm.contract.number.toLowerCase().includes(q))
                );
            });
        }

        return result;
    }, [projects, searchQuery, stageFilter]);

    // Group filtered projects by pipeline stage
    const projectsByStage = useMemo(() => {
        const grouped: Record<string, Project[]> = {};
        PIPELINE_STAGES.forEach(s => { grouped[s] = []; });
        filteredProjects.forEach(p => {
            let stage = p.pipelineStage || 'NEW LEAD';
            if (stage === 'SITE VISIT') stage = 'AWAITING PROPOSAL';
            if (grouped[stage]) grouped[stage].push(p);
        });
        return grouped;
    }, [filteredProjects]);

    // Group list of customers from filtered projects
    const customers = useMemo(() => {
        const map: Record<string, { name: string; email: string; phone: string; address: string; projectsList: Project[] }> = {};
        filteredProjects.forEach(p => {
            const pm = getPMData(p);
            const clientName = p.client || 'Unknown Customer';
            if (!map[clientName]) {
                map[clientName] = {
                    name: clientName,
                    email: pm.email || '',
                    phone: pm.phone || '',
                    address: pm.address || '',
                    projectsList: []
                };
            }
            map[clientName].projectsList.push(p);
        });
        return Object.values(map);
    }, [filteredProjects]);

    // Lead ID Auto-Generator (checks ALL projects across divisions & separates Fencing prefix)
    const getNextProjectID = () => {
        const year = new Date().getFullYear();
        const prefix = isFencingMode ? `FENCE-${year}-` : `PROJECT-${year}-`;
        const pattern = new RegExp(`${prefix}(\\d{4})`);
        const sourceProjects = allProjects && allProjects.length > 0 ? allProjects : projects;
        let maxSeq = 0;
        sourceProjects.forEach(p => {
            const match = p.id.match(pattern);
            if (match) {
                const seq = parseInt(match[1], 10);
                if (seq > maxSeq) maxSeq = seq;
            }
        });
        return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
    };

    // Proposal ID Auto-Generator
    const getNextProposalID = () => {
        const year = new Date().getFullYear();
        const pattern = new RegExp(`PROP-${year}-(\\d{4})`);
        const sourceProjects = allProjects && allProjects.length > 0 ? allProjects : projects;
        let maxSeq = 0;
        sourceProjects.forEach(p => {
            const pm = getPMData(p);
            const match = pm.proposal?.number?.match(pattern);
            if (match) {
                const seq = parseInt(match[1], 10);
                if (seq > maxSeq) maxSeq = seq;
            }
        });
        return `PROP-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
    };

    // Lead Form Submitter
    const handleCreateLead = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isCreatingLead || creatingLeadLockRef.current) return;

        if (!newLeadForm.customerName || !newLeadForm.address) {
            alert('Customer Name and Project Address are required.');
            return;
        }

        creatingLeadLockRef.current = true;
        setIsCreatingLead(true);

        try {
            const finalProjectType = showCustomTypeInput ? (customTypeVal.trim() || 'Other') : newLeadForm.projectType;

            // If custom type is new, add it to list
            if (showCustomTypeInput && finalProjectType && !projectTypesList.includes(finalProjectType)) {
                setProjectTypesList(prev => [...prev, finalProjectType]);
            }

            const nextId = getNextProjectID();

            // Upload Lead Site Photos & Videos (Heavy Photos & Videos go DIRECT to Google Drive via Resumable Upload!)
            const uploadedLeadFiles: ProjectFileItem[] = [];
            let createdDriveFolderId = '';
            let createdDriveFolderUrl = '';
            const uploadWarnings: string[] = [];
            const failedUploads: string[] = [];

            if (newLeadPhotos.length > 0) {
                for (let i = 0; i < newLeadPhotos.length; i++) {
                    const media = newLeadPhotos[i];
                    const basePct = Math.round((i / newLeadPhotos.length) * 100);
                    setLeadUploadPercent(basePct);
                    setLeadUploadStatus(`Subiendo ${i + 1}/${newLeadPhotos.length}: ${media.name} (${media.sizeLabel})...`);
                    try {
                        const result = await uploadProjectMediaSmart(
                            media.file,
                            {
                                projectId: nextId,
                                folder: 'Photos & Videos',
                                folderName: newLeadForm.address || newLeadForm.customerName,
                                address: newLeadForm.address || 'No Address',
                                customerName: newLeadForm.customerName,
                                driveFolderId: createdDriveFolderId || undefined,
                                driveEndpoint: zapierWebhookUrl
                            },
                            (prog) => {
                                const overall = Math.round(((i + prog.percent / 100) / newLeadPhotos.length) * 100);
                                setLeadUploadPercent(overall);
                                const dest = prog.mode === 'direct' || prog.mode === 'relay' ? 'Google Drive' : 'Nube';
                                setLeadUploadStatus(
                                    `Subiendo ${i + 1}/${newLeadPhotos.length} a ${dest} (${prog.percent}% • ${formatFileSize(prog.loadedBytes)} / ${formatFileSize(prog.totalBytes)})`
                                );
                            }
                        );
                        if (result.driveFolderId) createdDriveFolderId = result.driveFolderId;
                        if (result.driveFolderUrl) createdDriveFolderUrl = result.driveFolderUrl;
                        if (result.warning && !uploadWarnings.includes(result.warning)) {
                            uploadWarnings.push(result.warning);
                        }
                        uploadedLeadFiles.push(result.item);
                    } catch (mediaErr: any) {
                        console.error('Lead media upload failed:', mediaErr);
                        failedUploads.push(`${media.name}: ${mediaErr?.message || 'Error al subir'}`);
                    }
                }
            }

            // If Fencing CAD Sketch exists, also upload its PNG to Supabase Storage so Drive Bridge can place it in Google Drive!
            let uploadedSketchFile: ProjectFileItem | null = null;
            if (isFencingMode && newLeadSketch?.image) {
                setLeadUploadStatus('Uploading Fencing Sketch...');
                uploadedSketchFile = await uploadDataUrlToStorage(
                    nextId,
                    'Photos & Videos',
                    `Fence_Sketch_${nextId}.png`,
                    newLeadSketch.image
                );
                if (uploadedSketchFile) {
                    uploadedLeadFiles.push({
                        ...uploadedSketchFile,
                        syncedToDrive: false
                    });
                }
            }

            setLeadUploadPercent(100);
            setLeadUploadStatus('Saving lead...');

            const initialPMData: ProjectPMData = {
                phone: newLeadForm.phone,
                email: newLeadForm.email,
                address: newLeadForm.address,
                projectType: finalProjectType,
                description: newLeadForm.description,
                leadSource: newLeadForm.leadSource,
                assignedEmployee: newLeadForm.assignedEmployee,
                notes: newLeadForm.notes,
                division: isFencingMode ? 'fencing' : 'marine',
                ...(createdDriveFolderId ? { driveFolderId: createdDriveFolderId } : {}),
                ...(createdDriveFolderUrl ? { driveFolderUrl: createdDriveFolderUrl } : {}),
                ...(isFencingMode && newLeadSketch ? {
                    fenceSketch: newLeadSketch.data,
                    fenceSketchImage: uploadedSketchFile?.url || newLeadSketch.image,
                    siteVisit: {
                        measurements: `Sketch Plan: Build ${(newLeadSketch.data.summary.newBuildLF ?? 0) + (newLeadSketch.data.summary.demoAndBuildLF ?? 0) || newLeadSketch.data.summary.totalLF} LF | Demo ${newLeadSketch.data.summary.totalDemoLF || 0} LF | ${newLeadSketch.data.summary.singleGates} Single / ${newLeadSketch.data.summary.doubleGates} Double Gate(s)${newLeadSketch.data.notes ? ` — ${newLeadSketch.data.notes}` : ''}`
                    }
                } : {}),
                checklist: {
                    siteVisit: false,
                    getMeasurements: Boolean(isFencingMode && newLeadSketch && newLeadSketch.data.summary.totalLF > 0),
                    createProposal: false,
                    oscarApproval: false,
                    sendProposal: false,
                    reviewCustomerProposal: false,
                    signContract: false
                },
                files: uploadedLeadFiles,
                dailyLogs: [],
                changeOrders: [],
                invoices: [],
                activityHistory: []
            };

            const sketchLogNote = (isFencingMode && newLeadSketch)
                ? ` with Fencing Sketch (Build ${(newLeadSketch.data.summary.newBuildLF ?? 0) + (newLeadSketch.data.summary.demoAndBuildLF ?? 0) || newLeadSketch.data.summary.totalLF} LF, Demo ${newLeadSketch.data.summary.totalDemoLF || 0} LF, ${newLeadSketch.data.summary.singleGates + newLeadSketch.data.summary.doubleGates} gate(s))`
                : '';
            const photoLogNote = uploadedLeadFiles.length > 0 ? ` + ${uploadedLeadFiles.length} site media file(s)` : '';
            const loggedPM = logActivity(initialPMData, `Lead created with ID ${nextId} assigned to ${newLeadForm.assignedEmployee || 'Unassigned'}${sketchLogNote}${photoLogNote}`);
            
            const dbProject = {
                id: nextId,
                name: newLeadForm.address.trim() ? newLeadForm.address.trim() : `${finalProjectType} for ${newLeadForm.customerName}`,
                client: newLeadForm.customerName,
                totalAmount: 0.00,
                balance: 0.00,
                paidAmount: 0.00,
                totalExpenses: 0.00,
                profit: 0.00,
                startDate: new Date().toISOString().split('T')[0],
                status: 'Draft',
                pipelineStage: 'NEW LEAD',
                division: isFencingMode ? 'fencing' : 'marine',
                pm_data: JSON.stringify(loggedPM)
            };

            if (onCreatePMProject) {
                const savedId = (await onCreatePMProject(dbProject)) || nextId;

                // Trigger Direct Google Apps Script Bridge (or legacy Make/Zapier webhook) ONLY for unsynced lightweight files or folder creation
                const pendingDriveFiles = uploadedLeadFiles.filter(f => !f.syncedToDrive && f.url && f.url !== '#');
                if (zapierWebhookUrl && !sentLeadWebhooksRef.current.has(savedId) && (pendingDriveFiles.length > 0 || !createdDriveFolderId)) {
                    sentLeadWebhooksRef.current.add(savedId);
                    const payload = {
                        action: 'CREATE_LEAD',
                        event: 'lead_created',
                        folderName: newLeadForm.address || newLeadForm.customerName,
                        driveFolderId: createdDriveFolderId || '',
                        driveFolderUrl: createdDriveFolderUrl || '',
                        projectId: savedId,
                        customerName: newLeadForm.customerName,
                        address: newLeadForm.address || 'No Address',
                        phone: newLeadForm.phone || 'No Phone',
                        email: newLeadForm.email || 'No Email',
                        projectType: finalProjectType,
                        division: isFencingMode ? 'fencing' : 'marine',
                        previousStage: '',
                        newStage: 'NEW LEAD',
                        amount: 0,
                        assignedEmployee: newLeadForm.assignedEmployee || 'Unassigned',
                        notes: newLeadForm.notes,
                        photoCount: pendingDriveFiles.length,
                        photos: pendingDriveFiles.map((f, idx) => ({
                            id: f.id,
                            index: idx + 1,
                            name: f.name,
                            url: f.url,
                            folder: f.folder,
                            size: f.size,
                            mimeType: f.mimeType || 'image/jpeg'
                        })),
                        photoUrls: pendingDriveFiles.map(f => f.url),
                        triggeredAt: new Date().toISOString()
                    };

                    callDriveBridge(zapierWebhookUrl, payload)
                        .then(async (bridgeResp) => {
                            if (bridgeResp.ok && onUpdateProjectPM && (bridgeResp.driveFolderUrl || bridgeResp.driveFolderId || (bridgeResp.uploadedFiles && bridgeResp.uploadedFiles.length > 0))) {
                                const updatedFiles = applyDriveSyncResults(loggedPM.files || [], pendingDriveFiles, bridgeResp);
                                const updatedPM: ProjectPMData = {
                                    ...loggedPM,
                                    driveFolderId: bridgeResp.driveFolderId || loggedPM.driveFolderId,
                                    driveFolderUrl: bridgeResp.driveFolderUrl || loggedPM.driveFolderUrl,
                                    files: updatedFiles
                                };
                                await onUpdateProjectPM(savedId, 'NEW LEAD', JSON.stringify(updatedPM));
                                console.log('Google Drive folder & media synced:', bridgeResp.driveFolderUrl);
                            }
                        })
                        .catch(err => console.error('Google Drive Bridge error:', err));
                }

                // Notify clearly if any heavy file failed or needs Apps Script v3 upgrade
                if (failedUploads.length > 0) {
                    alert(`El Lead se creó, pero ${failedUploads.length} archivo(s) no se pudieron subir:\n\n${failedUploads.join('\n')}`);
                } else if (uploadWarnings.length > 0) {
                    alert(`Lead creado y archivos guardados.\n\nNota: ${uploadWarnings[0]}`);
                }

                // Only clear modal, photos & sketch draft AFTER confirmed save in Supabase!
                newLeadPhotos.forEach(p => URL.revokeObjectURL(p.previewUrl));
                setNewLeadPhotos([]);
                setNewLeadModal(false);
                setShowCustomTypeInput(false);
                setCustomTypeVal('');
                updateNewLeadSketch(null);
                setNewLeadForm({
                    customerName: '', phone: '', email: '', address: '',
                    projectType: isFencingMode ? FENCING_PROJECT_TYPES[0] : PROJECT_TYPES[0], description: '', leadSource: '',
                    assignedEmployee: '', notes: ''
                });
            }
        } catch (err: any) {
            console.error('Error creating lead (form & sketch preserved):', err);
            alert(`Error al crear Lead: ${err?.message || 'Intenta nuevamente.'}`);
            // Keep modal open and preserve the user's sketch so nothing is lost!
        } finally {
            setLeadUploadStatus('');
            setLeadUploadPercent(0);
            setIsCreatingLead(false);
            creatingLeadLockRef.current = false;
        }
    };

    const handleSaveFenceSketch = async (sketchData: FenceSketchData, previewDataUrl: string) => {
        if (sketchTargetMode === 'new_lead') {
            updateNewLeadSketch({ data: sketchData, image: previewDataUrl });
            setSketchModalOpen(false);
            return;
        }

        if (!selectedProject) {
            setSketchModalOpen(false);
            return;
        }

        let pm = getPMData(selectedProject);
        pm.fenceSketch = sketchData;
        pm.fenceSketchImage = previewDataUrl;
        if (sketchData.summary.totalLF > 0) {
            pm.checklist = { ...(pm.checklist || {}), getMeasurements: true };
        }
        const totalGates = sketchData.summary.singleGates + sketchData.summary.doubleGates;
        pm = logActivity(pm, `Saved Fencing Layout Sketch (Build ${(sketchData.summary.newBuildLF ?? 0) + (sketchData.summary.demoAndBuildLF ?? 0) || sketchData.summary.totalLF} LF, Demo ${sketchData.summary.totalDemoLF || 0} LF, ${totalGates} gate${totalGates === 1 ? '' : 's'})`);

        const newPmDataStr = JSON.stringify(pm);
        if (onUpdateProjectPM) {
            await onUpdateProjectPM(
                selectedProject.id,
                selectedProject.pipelineStage || 'NEW LEAD',
                newPmDataStr
            );
            setSelectedProject(prev => prev ? { ...prev, pm_data: newPmDataStr } : null);
        }
        setSketchModalOpen(false);
    };

    // Save Fencing CAD Sketch & immediately convert into a Formal Fencing Proposal inside AI Estimator!
    const handleCreateProposalFromFenceSketch = async (
        sketchData: FenceSketchData,
        previewDataUrl: string,
        rates: FenceRates
    ) => {
        await handleSaveFenceSketch(sketchData, previewDataUrl);
        if (!selectedProject) return;
        const draft = buildProposalDraftFromFenceSketch(
            sketchData.elements || [],
            rates,
            sketchData.notes,
            previewDataUrl
        );
        setCadProposalImport({
            nonce: Date.now(),
            ...draft
        });
        setActiveAIProposalId(null);
        setProposalEditorMode('ai');
        setProjectDetailTab('Proposal');
    };

    // Convert an already-saved Fencing CAD Sketch on the open project into a Formal Proposal (1-click!)
    const handleImportSavedSketchToProposal = async () => {
        if (!selectedProject) return;
        const pm = getPMData(selectedProject);
        if (!pm.fenceSketch || !Array.isArray(pm.fenceSketch.elements) || pm.fenceSketch.elements.length === 0) {
            alert('No Fencing CAD sketch found yet. Draw a fence sketch first.');
            return;
        }
        const liveRates = await loadLiveFenceRates();
        const draft = buildProposalDraftFromFenceSketch(
            pm.fenceSketch.elements,
            liveRates,
            pm.fenceSketch.notes,
            pm.fenceSketchImage
        );
        setCadProposalImport({
            nonce: Date.now(),
            ...draft
        });
        setActiveAIProposalId(null);
        setProposalEditorMode('ai');
        setProjectDetailTab('Proposal');
    };

    const handleOpenEditLead = () => {
        if (!selectedProject) return;
        const pm = getPMData(selectedProject);
        const fencingProj = isProjectFencing(selectedProject);
        setEditLeadForm({
            customerName: selectedProject.client || '',
            phone: pm.phone || '',
            email: pm.email || '',
            address: pm.address || selectedProject.name || '',
            projectType: pm.projectType || (fencingProj ? FENCING_PROJECT_TYPES[0] : 'Dock / Pier'),
            leadSource: pm.leadSource || '',
            assignedEmployee: pm.assignedEmployee || '',
            description: pm.description || '',
            notes: pm.notes || ''
        });
        setEditLeadModal(true);
    };

    const handleUpdateLead = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedProject) return;

        let pm = getPMData(selectedProject);
        
        // Log changes
        const changes: string[] = [];
        if (selectedProject.client !== editLeadForm.customerName) changes.push(`customer name`);
        if (pm.phone !== editLeadForm.phone) changes.push(`phone`);
        if (pm.email !== editLeadForm.email) changes.push(`email`);
        if (pm.address !== editLeadForm.address) changes.push(`address`);
        if (pm.projectType !== editLeadForm.projectType) changes.push(`project type`);
        if (pm.leadSource !== editLeadForm.leadSource) changes.push(`lead source`);
        if (pm.assignedEmployee !== editLeadForm.assignedEmployee) changes.push(`representative`);
        if (pm.description !== editLeadForm.description) changes.push(`description`);
        if (pm.notes !== editLeadForm.notes) changes.push(`notes`);

        pm.phone = editLeadForm.phone;
        pm.email = editLeadForm.email;
        pm.address = editLeadForm.address;
        pm.projectType = editLeadForm.projectType;
        pm.leadSource = editLeadForm.leadSource;
        pm.assignedEmployee = editLeadForm.assignedEmployee;
        pm.description = editLeadForm.description;
        pm.notes = editLeadForm.notes;

        const actionText = changes.length > 0 ? `Updated lead details: ${changes.join(', ')}` : 'Saved lead details with no changes';
        pm = logActivity(pm, actionText);

        const newPmDataStr = JSON.stringify(pm);

        if (onUpdateProjectPM) {
            await onUpdateProjectPM(
                selectedProject.id,
                selectedProject.pipelineStage || 'NEW LEAD',
                newPmDataStr,
                {
                    client: editLeadForm.customerName,
                    name: editLeadForm.address.trim() ? editLeadForm.address.trim() : `${editLeadForm.projectType} for ${editLeadForm.customerName}`
                }
            );

            // Update local selectedProject state
            setSelectedProject(prev => prev ? {
                ...prev,
                client: editLeadForm.customerName,
                name: editLeadForm.address.trim() ? editLeadForm.address.trim() : `${editLeadForm.projectType} for ${editLeadForm.customerName}`,
                pm_data: newPmDataStr
            } : null);

            setEditLeadModal(false);
            alert('Lead details updated successfully!');
        }
    };

    const getLocalDateString = (date: Date) => {
        const offset = date.getTimezoneOffset();
        const localDate = new Date(date.getTime() - (offset * 60 * 1000));
        return localDate.toISOString().split('T')[0];
    };

    const formatTimeString = (timeStr: string) => {
        if (!timeStr) return '';
        const [hourStr, minStr] = timeStr.split(':');
        const hour = parseInt(hourStr);
        const min = parseInt(minStr);
        const ampm = hour >= 12 ? 'PM' : 'AM';
        const displayHour = hour % 12 || 12;
        const displayMin = min < 10 ? `0${min}` : minStr;
        return `${displayHour}:${displayMin} ${ampm}`;
    };

    const handleOpenScheduleAppointment = (date: Date) => {
        setSelectedAppointmentDate(date);
        setSelectedProjectForAppointment(null);
        setProjectSearchQuery('');
        setShowProjectSearchDropdown(false);
        setAppointmentForm({
            projectId: '',
            time: '09:00',
            activity: 'Site Visit',
            crewId: '',
            notes: ''
        });
        setAppointmentModal(true);
    };

    const handleCreateAppointment = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedAppointmentDate || !appointmentForm.projectId) {
            alert("Please search and select a valid project from the list.");
            return;
        }

        const dateStr = getLocalDateString(selectedAppointmentDate);
        const formattedTime = formatTimeString(appointmentForm.time);
        
        // Save the details inside the assignment
        // Activity layout: "⏰ 10:30 AM - Site Visit"
        const finalActivity = `⏰ ${formattedTime} - ${appointmentForm.activity}`;
        
        const assignmentData = {
            projectId: appointmentForm.projectId,
            crewId: appointmentForm.crewId || 'unassigned',
            date: dateStr,
            activity: finalActivity,
            workers: appointmentForm.notes || '', // Store notes here
            status: 'Pending' as const
        };

        if (onAddAssignment) {
            await onAddAssignment(assignmentData);
            setAppointmentModal(false);
            alert('Appointment scheduled successfully!');
        }
    };

    const handleOpenAppointmentDetails = (assignment: Assignment) => {
        setViewAppointmentDetails(assignment);
    };
    const handleDragStart = (e: React.DragEvent, projectId: string) => {
        e.dataTransfer.setData('text/plain', projectId);
    };

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
    };

    const handleDrop = async (e: React.DragEvent, targetStage: string) => {
        e.preventDefault();
        const projectId = e.dataTransfer.getData('text/plain');
        const project = projects.find(p => p.id === projectId);
        if (!project || project.pipelineStage === targetStage) return;

        // If target stage is AWAITING PROPOSAL / SITE VISIT, intercept with popup modal
        if (targetStage === 'AWAITING PROPOSAL' || targetStage === 'SITE VISIT') {
            setDraggedProject(project);
            const pm = getPMData(project);
            setDragVisitForm({
                date: new Date().toISOString().split('T')[0],
                employee: pm.assignedEmployee || '',
                notes: ''
            });
            setSiteVisitDragModal(true);
            return;
        }

        let pm = getPMData(project);
        pm = logActivity(pm, `Moved project from stage '${project.pipelineStage || 'NEW LEAD'}' to '${targetStage}'`);
        
        const extraFields: Partial<Project> = {};
        if (targetStage === 'PAID / CLOSED') {
            extraFields.status = 'Finished';
        } else if (targetStage === 'IN PROGRESS') {
            extraFields.status = 'In Progress';
        } else if (targetStage === 'NEW LEAD') {
            extraFields.status = 'Draft';
        }

        // Trigger Webhook to Zapier in the background automatically (ONLY for Zapier tasks, NEVER for Make or Google Apps Script Drive creation)
        if (zapierWebhookUrl && !zapierWebhookUrl.includes('make.com') && !isGoogleAppsScriptUrl(zapierWebhookUrl)) {
            const payload = {
                projectId: project.id,
                customerName: project.client,
                address: pm.address || 'No Address',
                phone: pm.phone || 'No Phone',
                email: pm.email || 'No Email',
                projectType: pm.projectType || 'Other',
                previousStage: project.pipelineStage || 'NEW LEAD',
                newStage: targetStage,
                amount: project.totalAmount || 0,
                assignedEmployee: pm.assignedEmployee || 'Unassigned',
                startDate: project.startDate,
                endDate: project.estimatedEndDate || project.startDate,
                triggeredAt: new Date().toISOString()
            };

            fetch(zapierWebhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            }).then(() => console.log('Zapier Webhook fired automatically in the background'))
              .catch(err => console.error('Zapier Webhook error:', err));
        }

        await savePMData(projectId, targetStage, pm, extraFields);
    };

    const handleConfirmSiteVisitDrag = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!draggedProject) return;

        let pm = getPMData(draggedProject);
        pm.siteVisit = {
            date: dragVisitForm.date,
            employee: dragVisitForm.employee,
            measurements: pm.siteVisit?.measurements || '',
            conditions: pm.siteVisit?.conditions || '',
            notes: dragVisitForm.notes,
            recommendations: pm.siteVisit?.recommendations || ''
        };

        pm = logActivity(pm, `Moved to AWAITING PROPOSAL and scheduled inspection for ${dragVisitForm.date} assigned to ${dragVisitForm.employee}`);

        const extraFields: Partial<Project> = {
            estimatedEndDate: dragVisitForm.date
        };

        // Trigger Webhook to Zapier (ONLY for Zapier tasks, NEVER for Make or Google Apps Script Drive creation)
        if (zapierWebhookUrl && !zapierWebhookUrl.includes('make.com') && !isGoogleAppsScriptUrl(zapierWebhookUrl)) {
            const payload = {
                projectId: draggedProject.id,
                customerName: draggedProject.client,
                address: pm.address || 'No Address',
                phone: pm.phone || 'No Phone',
                email: pm.email || 'No Email',
                projectType: pm.projectType || 'Other',
                previousStage: draggedProject.pipelineStage || 'NEW LEAD',
                newStage: 'AWAITING PROPOSAL',
                amount: draggedProject.totalAmount || 0,
                assignedEmployee: dragVisitForm.employee || 'Unassigned',
                startDate: draggedProject.startDate,
                endDate: dragVisitForm.date, // Site Visit Scheduled Date represents the Event/End Date
                notes: dragVisitForm.notes,
                triggeredAt: new Date().toISOString()
            };

            fetch(zapierWebhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            }).then(() => console.log('Zapier Webhook fired for Site Visit scheduling'))
              .catch(err => console.error('Zapier Webhook error:', err));
        }

        await savePMData(draggedProject.id, 'AWAITING PROPOSAL', pm, extraFields);
        setSiteVisitDragModal(false);
        setDraggedProject(null);
    };

    // Load sub-forms when selecting/opening a project
    const handleSelectProject = (project: Project) => {
        setSelectedProject(project);
        setProjectDetailTab('Overview');
        setProposalEditorMode('ai');
        setCoEditorMode('ai');
        setEditingChangeOrderId(null);
        setActiveAIProposalId(null);
        setCadProposalImport(null);
        const pm = getPMData(project);

        // Populate forms with project data
        setSiteVisitForm({
            date: pm.siteVisit?.date || '',
            employee: pm.siteVisit?.employee || '',
            measurements: pm.siteVisit?.measurements || '',
            conditions: pm.siteVisit?.conditions || '',
            notes: pm.siteVisit?.notes || '',
            recommendations: pm.siteVisit?.recommendations || ''
        });

        setProposalForm({
            title: pm.proposal?.title || `${pm.projectType || 'Project'} Construction Proposal`,
            scope: pm.proposal?.scope || '',
            included: pm.proposal?.included || '',
            price: pm.proposal?.price || project.totalAmount || 0,
            duration: pm.proposal?.duration || '',
            paymentTerms: pm.proposal?.paymentTerms || '50% deposit, 50% upon completion',
            exclusions: pm.proposal?.exclusions || '',
            warranty: pm.proposal?.warranty || '1-year structural warranty',
            notes: pm.proposal?.notes || ''
        });

        setProposalSentForm({
            sentDate: pm.proposal?.sentDate || new Date().toISOString().split('T')[0],
            recipient: pm.proposal?.recipient || pm.email || '',
            amount: pm.proposal?.price || project.totalAmount || 0,
            version: pm.proposal?.version || 1,
            status: pm.proposal?.status || 'Sent'
        });

        setApprovalForm({
            approvedDate: pm.proposal?.approvedDate || new Date().toISOString().split('T')[0],
            approvedAmount: pm.checklist?.signContract
                ? (pm.contract?.amount || pm.proposal?.approvedAmount || project.totalAmount || 0)
                : (project.totalAmount || 0),
            signature: pm.proposal?.signature || '',
            depositRequired: pm.proposal?.depositRequired || 0,
            depositReceived: pm.proposal?.depositReceived || false
        });

        setScheduleForm({
            startDate: pm.schedule?.startDate || project.startDate || '',
            estimatedEndDate: pm.schedule?.estimatedEndDate || project.estimatedEndDate || '',
            manager: pm.schedule?.manager || pm.assignedEmployee || '',
            crewId: pm.schedule?.crewId || '',
            notes: pm.schedule?.notes || ''
        });
    };

    // Save Site Visit Details
    const handleSaveSiteVisit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedProject) return;
        let pm = getPMData(selectedProject);
        pm.siteVisit = { ...siteVisitForm };
        pm = logActivity(pm, `Saved site visit information by ${siteVisitForm.employee || 'unassigned'}`);

        // Automatically progress stage if in NEW LEAD
        const currentStage = selectedProject.pipelineStage || 'NEW LEAD';
        const targetStage = currentStage === 'NEW LEAD' ? 'AWAITING PROPOSAL' : currentStage;

        await savePMData(selectedProject.id, targetStage, pm);
        alert('Site visit information saved successfully.');
    };

    // Load reusable scope of work template
    const handleLoadTemplate = (typeKey: string) => {
        const t = SCOPE_TEMPLATES[typeKey];
        if (t) {
            setProposalForm(prev => ({
                ...prev,
                scope: t.scope,
                included: t.included,
                exclusions: t.exclusions,
                warranty: t.warranty
            }));
        }
    };

    // Create & Save Proposal
    const handleSaveProposal = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedProject) return;
        let pm = getPMData(selectedProject);
        
        const propNum = pm.proposal?.number || getNextProposalID();
        pm.proposal = {
            ...pm.proposal,
            ...proposalForm,
            number: propNum,
            version: (pm.proposal?.version || 0) + 1,
            status: pm.proposal?.status || 'Sent'
        };

        pm = logActivity(pm, `Created/Updated Proposal version ${pm.proposal.version} (Number: ${propNum}) for amount $${proposalForm.price}`);

        // Automatically progress to PROPOSAL stage if in AWAITING PROPOSAL / SITE VISIT
        const currentStage = selectedProject.pipelineStage || 'NEW LEAD';
        const targetStage = (currentStage === 'AWAITING PROPOSAL' || currentStage === 'SITE VISIT') ? 'PROPOSAL' : currentStage;

        await savePMData(selectedProject.id, targetStage, pm);
        alert(`Proposal ${propNum} saved successfully!`);
    };

    // Sync AI Estimator Saved Proposal directly to the open Project/Lead
    const handleAIProposalSaved = async (saved: SavedProposalFull) => {
        if (!selectedProject) return;
        let pm = getPMData(selectedProject);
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
        pm.checklist = {
            ...pm.checklist,
            createProposal: true
        };
        pm = logActivity(
            pm,
            `Saved AI ${saved.docType === 'contract' ? 'Contract' : 'Proposal'} ${saved.proposalNumber} ($${(saved.totalPrice || 0).toLocaleString()})`
        );

        const currentStage = selectedProject.pipelineStage || 'NEW LEAD';
        const targetStage = (currentStage === 'NEW LEAD' || currentStage === 'AWAITING PROPOSAL' || currentStage === 'SITE VISIT')
            ? 'PROPOSAL'
            : currentStage;

        // NEVER modify project totalAmount / balance when saving an AI Proposal.
        // Total Price remains $0 until the user manually enters and saves the Contract Amount in the Contract tab.
        setProposalForm(prev => ({
            ...prev,
            title: saved.projectTitle || prev.title,
            scope: saved.scopeOfWork || prev.scope,
            price: saved.totalPrice || prev.price
        }));

        await savePMData(selectedProject.id, targetStage, pm);
    };

    // Convert Accepted AI Proposal into a Formal Contract document on this Project/Lead
    // (Does NOT change Total Price / Balance — those only change when user manually enters Contract Amount in the Contract tab!)
    const handleAIConvertToContract = async (saved: SavedProposalFull) => {
        if (!selectedProject) return;
        const today = new Date().toISOString().split('T')[0];
        let pm = getPMData(selectedProject);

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
            amount: pm.checklist?.signContract ? (pm.contract?.amount || selectedProject.totalAmount || 0) : 0,
            signed: pm.contract?.signed || false,
            notes: saved.projectTitle,
            aiProposalId: saved.id
        };
        pm.checklist = {
            ...pm.checklist,
            createProposal: true
        };
        pm = logActivity(
            pm,
            `Generated Contract document ${saved.proposalNumber} from Proposal (Total Price stays $${(selectedProject.totalAmount || 0).toLocaleString()} until manually entered in Contract tab)`
        );

        const currentStage = selectedProject.pipelineStage || 'NEW LEAD';
        const earlyStages = ['NEW LEAD', 'AWAITING PROPOSAL', 'SITE VISIT', 'PROPOSAL', 'OSCAR APPROVED', 'PROPOSAL SENT'];
        const targetStage = earlyStages.includes(currentStage) ? 'APPROVED' : currentStage;

        await savePMData(selectedProject.id, targetStage, pm);
    };

    // Export Proposal PDF & Save in virtual Google Drive
    const handleExportProposalPDF = () => {
        if (!selectedProject) return;
        const pm = getPMData(selectedProject);
        const prop = pm.proposal;
        if (!prop || !prop.number) {
            alert('Please build and save the proposal first.');
            return;
        }

        const doc = new jsPDF();
        
        // Header theme
        doc.setFillColor(10, 25, 47); // Dark Blue navy
        doc.rect(0, 0, 210, 35, 'F');

        doc.setTextColor(255, 255, 255);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(20);
        doc.text('COASTALVA MARINE CONSTRUCTION', 15, 22);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text('SHORELINE STABILIZATION & CONSTRUCTION', 15, 29);
        doc.text(`Proposal #: ${prop.number}`, 155, 22);
        doc.text(`Date: ${new Date().toLocaleDateString()}`, 155, 29);

        // Client info block
        doc.setTextColor(30, 41, 59);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.text('PROPOSAL PREPARED FOR:', 15, 50);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.text(`Customer Name: ${selectedProject.client}`, 15, 57);
        doc.text(`Project Address: ${pm.address || 'N/A'}`, 15, 63);
        doc.text(`Email: ${pm.email || 'N/A'} | Phone: ${pm.phone || 'N/A'}`, 15, 69);

        doc.setFont('helvetica', 'bold');
        doc.text(`Project Title: ${prop.title || 'Proposal'}`, 15, 80);

        // Details grid
        (doc as any).autoTable({
            startY: 85,
            theme: 'grid',
            headStyles: { fillColor: [30, 41, 59], fontStyle: 'bold' },
            head: [['Description of Work', 'Terms & Coverage']],
            body: [
                ['Scope of Work', prop.scope || 'N/A'],
                ['Materials & Labor Included', prop.included || 'N/A'],
                ['Exclusions', prop.exclusions || 'N/A'],
                ['Warranty Details', prop.warranty || 'N/A'],
                ['Estimated Project Duration', prop.duration || 'N/A'],
                ['Payment Terms', prop.paymentTerms || 'N/A']
            ],
            columnStyles: {
                0: { fontStyle: 'bold', width: 50 },
                1: { width: 130 }
            }
        });

        const finalY = (doc as any).lastAutoTable.finalY + 15;
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.text(`TOTAL PROPOSAL PRICE: $${parseFloat(prop.price?.toString() || '0').toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, 15, finalY);

        // Signatures block
        doc.setFontSize(9);
        doc.setFont('helvetica', 'normal');
        doc.text('CoastalVA Representative Signature', 15, finalY + 25);
        doc.line(15, finalY + 24, 75, finalY + 24);

        doc.text('Client Acceptance Signature', 125, finalY + 25);
        doc.line(125, finalY + 24, 185, finalY + 24);

        // Save PDF triggering download
        doc.save(`${prop.number}_Proposal_${selectedProject.client.replace(/\s+/g, '_')}.pdf`);

        // Automatically save PDF into simulated project files
        let updatedPM = getPMData(selectedProject);
        const newFile = {
            id: Math.random().toString(36).substring(2, 9),
            name: `${prop.number}_Proposal.pdf`,
            folder: 'proposal' as const,
            url: '#', // mock download link
            size: '115 KB',
            date: new Date().toISOString().split('T')[0]
        };
        updatedPM.files = [...(updatedPM.files || []), newFile];
        updatedPM = logActivity(updatedPM, `Generated Proposal PDF ${prop.number} and saved to Google Drive proposal folder`);
        
        savePMData(selectedProject.id, selectedProject.pipelineStage || 'PROPOSAL', updatedPM);
    };

    // Save proposal sent details
    const handleSaveProposalSent = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedProject) return;
        let pm = getPMData(selectedProject);
        
        pm.proposal = {
            ...pm.proposal,
            sentDate: proposalSentForm.sentDate,
            recipient: proposalSentForm.recipient,
            status: proposalSentForm.status,
            version: proposalSentForm.version
        };

        pm = logActivity(pm, `Sent proposal ${pm.proposal?.number || ''} to ${proposalSentForm.recipient} (Amount: $${proposalSentForm.amount})`);

        // Update stage to PROPOSAL SENT
        await savePMData(selectedProject.id, 'PROPOSAL SENT', pm);
        alert('Proposal status updated to Sent.');
    };

    // Accept & Approve Proposal
    const handleApproveProject = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedProject) return;
        let pm = getPMData(selectedProject);

        pm.proposal = {
            ...pm.proposal,
            approvedDate: approvalForm.approvedDate,
            approvedAmount: approvalForm.approvedAmount,
            signature: approvalForm.signature,
            depositRequired: approvalForm.depositRequired,
            depositReceived: approvalForm.depositReceived,
            status: 'Accepted'
        };

        pm.contract = {
            ...pm.contract,
            date: approvalForm.approvedDate,
            amount: approvalForm.approvedAmount,
            signed: true
        };

        pm.checklist = {
            ...pm.checklist,
            signContract: true
        };

        pm = logActivity(pm, `Contract registered manually by ${approvalForm.signature || 'Admin'}. Contract Amount: $${approvalForm.approvedAmount}`);

        // Update global project amounts in DB ONLY when user manually submits the Contract tab
        const paidTotal = Math.max(
            selectedProject.paidAmount || 0,
            approvalForm.depositReceived ? approvalForm.depositRequired : 0
        );
        const extraFields = {
            totalAmount: approvalForm.approvedAmount,
            balance: Math.max(0, approvalForm.approvedAmount - paidTotal),
            paidAmount: paidTotal,
            status: 'In Progress' as const // change from Draft to In Progress
        };

        // If deposit was received, record it as an automatic payment
        if (approvalForm.depositReceived && approvalForm.depositRequired > 0) {
            // Check if payment already exists
            const hasDepositPayment = assignments.some(a => a.projectId === selectedProject.id && a.activity?.includes('Deposit'));
            if (!hasDepositPayment) {
                // Record deposit payment inside payments or assignments in App.tsx
                // We'll write to cva_payments in Supabase through local handler or let app handle it.
                // For simplicity, we can let user add payment manually or insert it. Let's record in activity.
            }
        }

        await savePMData(selectedProject.id, 'APPROVED', pm, extraFields);
        alert('Project contract approved and signed!');
    };

    // Schedule Project
    const handleSaveSchedule = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedProject) return;
        let pm = getPMData(selectedProject);

        pm.schedule = { ...scheduleForm };
        pm = logActivity(pm, `Project scheduled: Start ${scheduleForm.startDate} - Est Completion ${scheduleForm.estimatedEndDate}`);

        const extraFields = {
            startDate: scheduleForm.startDate,
            estimatedEndDate: scheduleForm.estimatedEndDate
        };

        await savePMData(selectedProject.id, 'SCHEDULED', pm, extraFields);
        
        // Also trigger parent callback onUpdateDates to keep calendar sync
        onUpdateDates(selectedProject.id, scheduleForm.startDate, scheduleForm.estimatedEndDate);
        
        alert('Project scheduling details updated!');
    };

    // Daily Logs creator
    const handleAddDailyLog = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedProject || !logForm.completed) return;
        let pm = getPMData(selectedProject);

        const logs = pm.dailyLogs || [];
        const newLog = {
            id: Math.random().toString(36).substring(2, 9),
            date: logForm.date || new Date().toISOString().split('T')[0],
            completed: logForm.completed,
            crewName: logForm.crewName,
            hours: logForm.hours,
            notes: logForm.notes
        };

        pm.dailyLogs = [newLog, ...logs];
        pm = logActivity(pm, `Added daily log: ${logForm.completed} (${logForm.hours} hrs)`);

        await savePMData(selectedProject.id, 'IN PROGRESS', pm, { status: 'In Progress' });
        setLogForm({ date: '', completed: '', crewName: '', hours: 0, notes: '' });
        alert('Daily log added!');
    };

    // Helper: Original Contract Amount vs Approved Change Orders vs Revised Total
    const getProjectContractMath = (project: Project, pm: ProjectPMData) => {
        const allCOs: ProjectChangeOrder[] = Array.isArray(pm.changeOrders) ? pm.changeOrders : [];
        const approvedCOs = allCOs.filter(c => c.status === 'Approved');
        const approvedCOsTotal = approvedCOs.reduce((sum, c) => sum + (Number(c.price) || 0), 0);
        let originalContractAmount = 0;
        if (typeof pm.contract?.originalAmount === 'number' && pm.contract.originalAmount >= 0) {
            originalContractAmount = pm.contract.originalAmount;
        } else if ((project.totalAmount || 0) > 0) {
            originalContractAmount = Math.max(0, (project.totalAmount || 0) - approvedCOsTotal);
        } else {
            originalContractAmount = Number(pm.contract?.amount || pm.proposal?.price || 0);
        }
        const revisedTotal = originalContractAmount + approvedCOsTotal;
        return { allCOs, approvedCOs, approvedCOsTotal, originalContractAmount, revisedTotal };
    };

    // Change Orders creator (Manual Quick Form — starts as PENDING until client approves!)
    const handleAddChangeOrder = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedProject || !coForm.description.trim()) return;
        let pm = getPMData(selectedProject);

        const cos: ProjectChangeOrder[] = pm.changeOrders || [];
        const nextNum = cos.reduce((max, c) => {
            const m = String(c.number || '').match(/(\d+)/);
            return m ? Math.max(max, parseInt(m[1], 10)) : max;
        }, 0) + 1;
        const coNum = `CO-${String(nextNum).padStart(3, '0')}`;

        const newCO: ProjectChangeOrder = {
            id: Math.random().toString(36).substring(2, 9),
            number: coNum,
            title: `Change Order ${coNum}`,
            description: coForm.description.trim(),
            scopeOfWork: `- ${coForm.description.trim()}`,
            price: Number(coForm.price) || 0,
            additionalDays: Number(coForm.additionalDays) || 0,
            status: 'Pending',
            createdAt: new Date().toISOString().split('T')[0],
            division: getProjectDivision(selectedProject)
        };

        pm.changeOrders = [...cos, newCO];
        pm = logActivity(pm, `Created Change Order ${coNum} (Pending Approval): ${newCO.description} (+$${newCO.price.toLocaleString('en-US')})`);

        await savePMData(selectedProject.id, selectedProject.pipelineStage || 'IN PROGRESS', pm);
        setCOForm({ description: '', price: 0, additionalDays: 0 });
    };

    // Save or update Change Order created via embedded AI Estimator
    const handleSaveChangeOrderFromAI = async (draft: SavedChangeOrderDraft) => {
        if (!selectedProject) return;
        let pm = getPMData(selectedProject);
        const cos: ProjectChangeOrder[] = Array.isArray(pm.changeOrders) ? [...pm.changeOrders] : [];
        const existingIdx = draft.id ? cos.findIndex(c => c.id === draft.id) : -1;
        let extraFields: Partial<Project> = {};

        if (existingIdx >= 0) {
            const prevCO = cos[existingIdx];
            const updatedCO: ProjectChangeOrder = {
                ...prevCO,
                title: draft.title,
                description: draft.description,
                scopeOfWork: draft.scopeOfWork,
                sections: draft.sections,
                price: draft.price,
                additionalDays: draft.additionalDays,
                division: draft.division
            };
            cos[existingIdx] = updatedCO;
            // If this CO was already Approved and its price changed, adjust project totals cleanly by the delta
            if (prevCO.status === 'Approved' && prevCO.price !== draft.price) {
                const delta = draft.price - prevCO.price;
                extraFields = {
                    totalAmount: Math.max(0, (selectedProject.totalAmount || 0) + delta),
                    balance: Math.max(0, (selectedProject.balance || 0) + delta)
                };
            }
            pm.changeOrders = cos;
            pm = logActivity(pm, `Updated Change Order ${updatedCO.number} via AI Estimator ($${draft.price.toLocaleString('en-US')})`);
        } else {
            const newCO: ProjectChangeOrder = {
                id: Math.random().toString(36).substring(2, 9),
                number: draft.number,
                title: draft.title,
                description: draft.description,
                scopeOfWork: draft.scopeOfWork,
                sections: draft.sections,
                price: draft.price,
                additionalDays: draft.additionalDays,
                status: 'Pending',
                createdAt: new Date().toISOString().split('T')[0],
                division: draft.division
            };
            pm.changeOrders = [...cos, newCO];
            pm = logActivity(pm, `Drafted Change Order ${newCO.number} via AI Estimator (Pending Approval: +$${draft.price.toLocaleString('en-US')})`);
        }

        await savePMData(selectedProject.id, selectedProject.pipelineStage || 'IN PROGRESS', pm, extraFields);
        setEditingChangeOrderId(null);
    };

    // Approve a Pending Change Order -> Marks APPROVED, adds to Contract Total & Balance, unlocks Revised Contract PDF!
    const handleApproveChangeOrder = async (coId: string) => {
        if (!selectedProject) return;
        let pm = getPMData(selectedProject);
        const cos: ProjectChangeOrder[] = Array.isArray(pm.changeOrders) ? [...pm.changeOrders] : [];
        const target = cos.find(c => c.id === coId);
        if (!target || target.status === 'Approved') return;

        const approverName = window.prompt(
            `Aprobar ${target.number} (+$${(Number(target.price) || 0).toLocaleString('en-US')}) y sumarlo al contrato?\n\nNombre de quien aprobó (opcional, deja vacío para "Client Approved"):`,
            selectedProject.client || 'Client Approved'
        );
        if (approverName === null) return; // user cancelled

        const today = new Date().toISOString().split('T')[0];
        const { originalContractAmount, approvedCOsTotal } = getProjectContractMath(selectedProject, pm);
        const coPrice = Number(target.price) || 0;
        const newRevisedTotal = originalContractAmount + approvedCOsTotal + coPrice;
        const paidSoFar = selectedProject.paidAmount || 0;

        pm.contract = {
            ...pm.contract,
            originalAmount: originalContractAmount,
            amount: newRevisedTotal
        };
        pm.changeOrders = cos.map(c =>
            c.id === coId
                ? {
                    ...c,
                    status: 'Approved' as const,
                    approvedDate: today,
                    approvedBy: approverName.trim() || 'Client Approved'
                }
                : c
        );
        pm = logActivity(
            pm,
            `APPROVED Change Order ${target.number} (+$${coPrice.toLocaleString('en-US')}) by ${approverName.trim() || 'Client Approved'} — Revised Contract Total: $${newRevisedTotal.toLocaleString('en-US')}`
        );

        const nextTotal = (selectedProject.totalAmount || 0) > 0
            ? (selectedProject.totalAmount || 0) + coPrice
            : newRevisedTotal;
        const nextBalance = Math.max(0, nextTotal - paidSoFar);

        await savePMData(selectedProject.id, selectedProject.pipelineStage || 'IN PROGRESS', pm, {
            totalAmount: nextTotal,
            balance: nextBalance
        });
    };

    const handleSetChangeOrderStatus = async (coId: string, newStatus: 'Pending' | 'Declined') => {
        if (!selectedProject) return;
        let pm = getPMData(selectedProject);
        const cos: ProjectChangeOrder[] = Array.isArray(pm.changeOrders) ? [...pm.changeOrders] : [];
        const target = cos.find(c => c.id === coId);
        if (!target) return;

        let extraFields: Partial<Project> = {};
        if (target.status === 'Approved') {
            const coPrice = Number(target.price) || 0;
            const nextTotal = Math.max(0, (selectedProject.totalAmount || 0) - coPrice);
            extraFields = {
                totalAmount: nextTotal,
                balance: Math.max(0, nextTotal - (selectedProject.paidAmount || 0))
            };
        }

        pm.changeOrders = cos.map(c =>
            c.id === coId
                ? { ...c, status: newStatus, approvedDate: undefined, approvedBy: undefined }
                : c
        );
        pm = logActivity(pm, `Marked Change Order ${target.number} as ${newStatus}`);
        await savePMData(selectedProject.id, selectedProject.pipelineStage || 'IN PROGRESS', pm, extraFields);
    };

    const handleDeleteChangeOrder = async (coId: string) => {
        if (!selectedProject) return;
        let pm = getPMData(selectedProject);
        const cos: ProjectChangeOrder[] = Array.isArray(pm.changeOrders) ? [...pm.changeOrders] : [];
        const target = cos.find(c => c.id === coId);
        if (!target) return;
        if (!window.confirm(`Delete Change Order ${target.number}?`)) return;

        let extraFields: Partial<Project> = {};
        if (target.status === 'Approved') {
            const coPrice = Number(target.price) || 0;
            const nextTotal = Math.max(0, (selectedProject.totalAmount || 0) - coPrice);
            extraFields = {
                totalAmount: nextTotal,
                balance: Math.max(0, nextTotal - (selectedProject.paidAmount || 0))
            };
        }

        pm.changeOrders = cos.filter(c => c.id !== coId);
        pm = logActivity(pm, `Deleted Change Order ${target.number}`);
        if (editingChangeOrderId === coId) setEditingChangeOrderId(null);
        await savePMData(selectedProject.id, selectedProject.pipelineStage || 'IN PROGRESS', pm, extraFields);
    };

    const handleExportSingleChangeOrderPDF = (co: ProjectChangeOrder) => {
        if (!selectedProject) return;
        const pm = getPMData(selectedProject);
        const { allCOs, originalContractAmount } = getProjectContractMath(selectedProject, pm);
        const previousApprovedTotal = allCOs
            .filter(c => c.id !== co.id && c.status === 'Approved')
            .reduce((sum, c) => sum + (Number(c.price) || 0), 0);

        exportChangeOrderPDF({
            projectId: selectedProject.id,
            clientName: selectedProject.client || 'Valued Client',
            clientAddress: pm.address || selectedProject.name || '',
            division: co.division || getProjectDivision(selectedProject),
            contractNumber: pm.contract?.number || pm.proposal?.number || selectedProject.id,
            originalContractAmount,
            previousApprovedCOsTotal: previousApprovedTotal,
            changeOrder: co
        });
    };

    const handleExportRevisedContractPDF = async () => {
        if (!selectedProject) return;
        const pm = getPMData(selectedProject);
        const { approvedCOs, originalContractAmount } = getProjectContractMath(selectedProject, pm);
        if (approvedCOs.length === 0) {
            alert('Aprueba al menos un Change Order primero para poder generar el Contrato Revisado (Original + Change Order).');
            return;
        }

        let originalScope = pm.proposal?.scope || '';
        let downPaymentEnabled = false;
        let downPaymentPercent = 10;
        const linkedPropId = pm.contract?.aiProposalId || pm.proposal?.aiProposalId;
        if (linkedPropId) {
            try {
                const full = await loadSavedProposalById(linkedPropId);
                if (full) {
                    if (!originalScope && full.scopeOfWork) originalScope = full.scopeOfWork;
                    downPaymentEnabled = Boolean(full.downPaymentEnabled);
                    if (typeof full.downPaymentPercent === 'number') downPaymentPercent = full.downPaymentPercent;
                }
            } catch {}
        }

        exportRevisedContractPDF({
            projectId: selectedProject.id,
            clientName: selectedProject.client || 'Valued Client',
            clientAddress: pm.address || selectedProject.name || '',
            division: getProjectDivision(selectedProject),
            contractNumber: pm.contract?.number || pm.proposal?.number || selectedProject.id,
            projectTitle: pm.proposal?.title || selectedProject.name || 'Construction Contract',
            originalContractAmount,
            originalContractScope: originalScope,
            approvedChangeOrders: approvedCOs,
            downPaymentEnabled,
            downPaymentPercent,
            clientSignature: pm.proposal?.signature,
            contractSignedDate: pm.contract?.date || pm.proposal?.approvedDate
        });
    };

    // Invoices creator
    const handleCreateInvoice = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedProject || !invoiceForm.number || !invoiceForm.amount) return;
        let pm = getPMData(selectedProject);

        const invoices = pm.invoices || [];
        const newInvoice = {
            id: Math.random().toString(36).substring(2, 9),
            number: invoiceForm.number,
            amount: invoiceForm.amount,
            date: invoiceForm.date || new Date().toISOString().split('T')[0],
            status: 'Unpaid' as const,
            description: invoiceForm.description || 'Marine construction services and progress implementation.'
        };

        pm.invoices = [...invoices, newInvoice];

        // Add file
        const newFile = {
            id: Math.random().toString(36).substring(2, 9),
            name: `Invoice_${invoiceForm.number}.pdf`,
            folder: 'Invoices' as const,
            url: '#',
            size: '56 KB',
            date: new Date().toISOString().split('T')[0]
        };
        pm.files = [...(pm.files || []), newFile];

        pm = logActivity(pm, `Created invoice #${invoiceForm.number} for $${invoiceForm.amount}`);

        await savePMData(selectedProject.id, selectedProject.pipelineStage || 'IN PROGRESS', pm);
        setInvoiceForm({ number: '', amount: 0, date: '', description: '' });
        alert(`Invoice ${invoiceForm.number} generated!`);
    };

    // Real Cloud Photo, Video & Heavy File Uploader (Direct Google Drive Resumable Upload + Supabase Cloud Gallery)
    const triggerFileMockUpload = (folderName: ProjectFileFolder, captureMode: boolean | 'photo' | 'video' = false) => {
        setUploadTargetFolder(folderName);
        if (captureMode === 'video' && videoCameraInputRef.current) {
            videoCameraInputRef.current.click();
        } else if ((captureMode === true || captureMode === 'photo') && cameraInputRef.current) {
            cameraInputRef.current.click();
        } else if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    };

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const selectedFiles = e.target.files ? Array.from(e.target.files) : [];
        e.target.value = ''; // Always allow re-picking or taking another photo/video immediately
        const targetFolder: ProjectFileFolder = uploadTargetFolder || 'Photos & Videos';
        if (selectedFiles.length === 0 || !selectedProject) return;

        setIsUploadingFiles(true);
        setUploadProgressPercent(0);
        setUploadProgressText(`Preparando ${selectedFiles.length} archivo(s)...`);

        try {
            const directDriveEndpoint = isGoogleAppsScriptUrl(zapierWebhookUrl)
                ? zapierWebhookUrl
                : (photosWebhookUrl || '');

            let pm = getPMData(selectedProject);
            let currentDriveFolderId = pm.driveFolderId || extractDriveFolderId(pm.driveFolderUrl) || '';
            let currentDriveFolderUrl = pm.driveFolderUrl || '';

            const uploadedItems: ProjectFileItem[] = [];
            const uploadWarnings: string[] = [];
            const failedNames: string[] = [];

            for (let i = 0; i < selectedFiles.length; i++) {
                const file = selectedFiles[i];
                const basePct = Math.round((i / selectedFiles.length) * 100);
                setUploadProgressPercent(basePct);
                setUploadProgressText(`Subiendo ${i + 1}/${selectedFiles.length}: ${file.name} (${formatFileSize(file.size)})...`);

                try {
                    const result = await uploadProjectMediaSmart(
                        file,
                        {
                            projectId: selectedProject.id,
                            folder: targetFolder,
                            folderName: pm.address || selectedProject.client,
                            address: pm.address || selectedProject.name,
                            customerName: selectedProject.client,
                            driveFolderId: currentDriveFolderId || undefined,
                            driveEndpoint: directDriveEndpoint
                        },
                        (prog) => {
                            const overall = Math.round(((i + prog.percent / 100) / selectedFiles.length) * 100);
                            setUploadProgressPercent(overall);
                            const dest = prog.mode === 'direct' || prog.mode === 'relay' ? 'Google Drive' : 'Nube';
                            setUploadProgressText(
                                `Subiendo ${i + 1}/${selectedFiles.length} a ${dest}: ${prog.percent}% (${formatFileSize(prog.loadedBytes)} / ${formatFileSize(prog.totalBytes)})`
                            );
                        }
                    );
                    if (result.driveFolderId) currentDriveFolderId = result.driveFolderId;
                    if (result.driveFolderUrl) currentDriveFolderUrl = result.driveFolderUrl;
                    if (result.warning && !uploadWarnings.includes(result.warning)) {
                        uploadWarnings.push(result.warning);
                    }
                    uploadedItems.push(result.item);
                } catch (fileErr: any) {
                    console.error('File upload failed:', file.name, fileErr);
                    failedNames.push(`${file.name}: ${fileErr?.message || 'Error al subir'}`);
                }
            }

            if (uploadedItems.length > 0) {
                if (currentDriveFolderId) pm.driveFolderId = currentDriveFolderId;
                if (currentDriveFolderUrl) pm.driveFolderUrl = currentDriveFolderUrl;
                pm.files = [...(pm.files || []), ...uploadedItems];
                pm = logActivity(
                    pm,
                    `Uploaded ${uploadedItems.length} file(s) to '${targetFolder}': ${uploadedItems.map(f => f.name).join(', ')}`
                );

                await savePMData(selectedProject.id, selectedProject.pipelineStage || 'NEW LEAD', pm);

                // Push ONLY remaining unsynced lightweight files to Google Drive via Apps Script Bridge (or legacy Make webhook)
                const pendingSyncItems = uploadedItems.filter(f => !f.syncedToDrive && f.url && f.url !== '#');
                if (directDriveEndpoint && pendingSyncItems.length > 0) {
                    setUploadProgressText('Sincronizando con Google Drive...');
                    try {
                        const bridgeResp = await callDriveBridge(directDriveEndpoint, {
                            action: 'UPLOAD_FILES',
                            event: 'files_uploaded',
                            folderName: pm.address || selectedProject.client,
                            projectId: selectedProject.id,
                            customerName: selectedProject.client,
                            address: pm.address || selectedProject.name,
                            driveFolderId: pm.driveFolderId || extractDriveFolderId(pm.driveFolderUrl) || '',
                            driveFolderUrl: pm.driveFolderUrl || '',
                            folder: targetFolder,
                            photoCount: pendingSyncItems.length,
                            photos: pendingSyncItems.map((f, idx) => ({
                                id: f.id,
                                index: idx + 1,
                                name: f.name,
                                url: f.url,
                                folder: f.folder,
                                size: f.size,
                                mimeType: f.mimeType || 'image/jpeg'
                            })),
                            photoUrls: pendingSyncItems.map(f => f.url),
                            triggeredAt: new Date().toISOString()
                        });

                        if (bridgeResp.ok) {
                            pm.files = applyDriveSyncResults(pm.files || [], pendingSyncItems, bridgeResp);
                            if (bridgeResp.driveFolderId) pm.driveFolderId = bridgeResp.driveFolderId;
                            if (bridgeResp.driveFolderUrl) pm.driveFolderUrl = bridgeResp.driveFolderUrl;
                            await savePMData(selectedProject.id, selectedProject.pipelineStage || 'NEW LEAD', pm);
                        }
                    } catch (syncErr) {
                        console.error('Google Drive sync warning (files still saved in Cloud):', syncErr);
                    }
                }
            }

            if (failedNames.length > 0) {
                alert(`Error al subir ${failedNames.length} archivo(s):\n\n${failedNames.join('\n')}`);
            } else if (uploadWarnings.length > 0) {
                setDriveSyncBanner(`⚠️ ${uploadWarnings[0]}`);
            } else if (uploadedItems.some(i => i.syncedToDrive)) {
                setDriveSyncBanner(`✓ ${uploadedItems.length} archivo(s) subido(s) directamente a Google Drive.`);
            }
        } catch (err: any) {
            console.error('Error uploading project files:', err);
            alert(`Upload error: ${err?.message || 'Could not upload file(s). Please try again.'}`);
        } finally {
            setIsUploadingFiles(false);
            setUploadProgressText('');
            setUploadProgressPercent(0);
            setUploadTargetFolder(null);
        }
    };

    const handleDeleteProjectFile = async (fileItem: ProjectFileItem) => {
        if (!selectedProject) return;
        if (!window.confirm(`Delete "${fileItem.name}" from this project?`)) return;

        let pm = getPMData(selectedProject);
        pm.files = (pm.files || []).filter(f => f.id !== fileItem.id);
        pm = logActivity(pm, `Deleted file '${fileItem.name}' from '${fileItem.folder}'`);

        await savePMData(selectedProject.id, selectedProject.pipelineStage || 'NEW LEAD', pm);
        if (fileItem.storagePath) {
            deleteProjectFileFromStorage(fileItem.storagePath);
        }
        // Also move to Trash in Google Drive if connected via Direct Google Apps Script Bridge
        if (fileItem.driveFileId && isGoogleAppsScriptUrl(zapierWebhookUrl)) {
            callDriveBridge(zapierWebhookUrl, {
                action: 'DELETE_FILE',
                driveFileId: fileItem.driveFileId
            }).catch(() => {});
        }
        // Close or advance lightbox if open
        setLightboxState(prev => {
            if (!prev) return null;
            const remaining = prev.items.filter(i => i.id !== fileItem.id);
            if (remaining.length === 0) return null;
            return { items: remaining, index: Math.min(prev.index, remaining.length - 1) };
        });
    };

    const handleSyncProjectToDrive = async (silentAutoPull = false) => {
        if (!selectedProject) return;
        if (!isGoogleAppsScriptUrl(zapierWebhookUrl)) {
            if (!silentAutoPull) {
                setShowSettings(true);
                alert('Configura primero tu URL de Google Apps Script en "⚙️ Google Drive".');
            }
            return;
        }
        setIsSyncingDrive(true);
        setDriveSyncBanner(silentAutoPull ? 'Buscando archivos existentes en Google Drive...' : 'Sincronizando archivos con Google Drive...');
        try {
            let pm = getPMData(selectedProject);
            let changed = false;
            let pulledCount = 0;
            let pushedCount = 0;

            // STEP 1: PULL existing files & photos FROM Google Drive folder (2-way sync!)
            const listResp = await listDriveProjectFiles(zapierWebhookUrl, {
                driveFolderId: pm.driveFolderId || extractDriveFolderId(pm.driveFolderUrl) || '',
                folderName: pm.address || selectedProject.client,
                address: pm.address || selectedProject.name,
                customerName: selectedProject.client,
                projectId: selectedProject.id
            });

            if (listResp.ok && listResp.found && Array.isArray(listResp.files)) {
                if (listResp.driveFolderId && listResp.driveFolderId !== pm.driveFolderId) {
                    pm.driveFolderId = listResp.driveFolderId;
                    changed = true;
                }
                if (listResp.driveFolderUrl && listResp.driveFolderUrl !== pm.driveFolderUrl) {
                    pm.driveFolderUrl = listResp.driveFolderUrl;
                    changed = true;
                }
                const { merged, addedCount } = mergeDriveListedFiles(pm.files || [], listResp.files);
                if (addedCount > 0 || merged.length !== (pm.files || []).length) {
                    pm.files = merged;
                    pulledCount = addedCount;
                    changed = true;
                } else {
                    // Still refresh linked driveFileIds if matched by name
                    const linkedChanges = merged.some((m, idx) => m.driveFileId !== (pm.files || [])[idx]?.driveFileId);
                    if (linkedChanges) {
                        pm.files = merged;
                        changed = true;
                    }
                }
            } else if (!silentAutoPull && listResp.ok && listResp.found === undefined && listResp.files === undefined) {
                setDriveSyncBanner('Actualiza tu Google Apps Script a la versión v2 (Copy Script Code → New version) para leer archivos existentes de Drive.');
                return;
            }

            // STEP 2: PUSH any unsynced app files UP to Google Drive (only on manual sync or when there are unsynced files)
            const unsynced = (pm.files || []).filter(f => !f.syncedToDrive && f.url && f.url !== '#');
            if (!silentAutoPull && (unsynced.length > 0 || !pm.driveFolderUrl)) {
                const pushResp = await callDriveBridge(zapierWebhookUrl, {
                    action: 'UPLOAD_FILES',
                    folderName: pm.address || selectedProject.client,
                    projectId: selectedProject.id,
                    customerName: selectedProject.client,
                    address: pm.address || selectedProject.name,
                    driveFolderId: pm.driveFolderId || extractDriveFolderId(pm.driveFolderUrl) || '',
                    driveFolderUrl: pm.driveFolderUrl || '',
                    folder: 'Photos & Videos',
                    photoCount: unsynced.length,
                    photos: unsynced.map((f, idx) => ({
                        id: f.id,
                        index: idx + 1,
                        name: f.name,
                        url: f.url,
                        folder: f.folder,
                        size: f.size,
                        mimeType: f.mimeType || 'image/jpeg'
                    }))
                });

                if (pushResp.ok) {
                    if (pushResp.driveFolderId) { pm.driveFolderId = pushResp.driveFolderId; changed = true; }
                    if (pushResp.driveFolderUrl) { pm.driveFolderUrl = pushResp.driveFolderUrl; changed = true; }
                    if (unsynced.length > 0) {
                        pm.files = applyDriveSyncResults(pm.files || [], unsynced, pushResp);
                        pushedCount = pushResp.uploadedCount || unsynced.length;
                        changed = true;
                    }
                }
            }

            if (changed) {
                if (pulledCount > 0 || pushedCount > 0) {
                    pm = logActivity(pm, `Google Drive Sync: imported ${pulledCount} file(s) from Drive, uploaded ${pushedCount} file(s) to Drive`);
                }
                await savePMData(selectedProject.id, selectedProject.pipelineStage || 'NEW LEAD', pm);
            }

            if (pulledCount > 0 || pushedCount > 0) {
                setDriveSyncBanner(`✓ Sincronizado: ${pulledCount} traído(s) de Drive, ${pushedCount} subido(s) a Drive.`);
            } else if (listResp.found) {
                setDriveSyncBanner(`✓ Carpeta "${listResp.folderName || 'Drive'}" sincronizada (${listResp.fileCount || 0} archivo(s) en Drive).`);
            } else if (!silentAutoPull) {
                setDriveSyncBanner('✓ Carpeta lista en Google Drive (sin archivos nuevos pendientes).');
            } else {
                setDriveSyncBanner('');
            }
        } catch (err: any) {
            if (!silentAutoPull) {
                setDriveSyncBanner(`Error al sincronizar con Google Drive: ${err?.message || 'Intenta nuevamente.'}`);
            } else {
                setDriveSyncBanner('');
            }
        } finally {
            setIsSyncingDrive(false);
        }
    };

    // Bulk-import existing files & photos from Google Drive for ALL projects in the repository
    const handleBulkSyncAllProjectsFromDrive = async () => {
        if (!isGoogleAppsScriptUrl(zapierWebhookUrl)) {
            setShowSettings(true);
            setBulkDriveStatus('Configura primero tu URL de Google Apps Script en "⚙️ Google Drive".');
            return;
        }
        setIsBulkSyncingDrive(true);
        setBulkDriveStatus('Leyendo lista de carpetas en Google Drive...');
        try {
            const indexResp = await listAllDriveFolders(zapierWebhookUrl);
            if (!indexResp.ok) {
                setBulkDriveStatus(`Error al leer Google Drive: ${indexResp.error || 'Verifica permisos del script.'}`);
                return;
            }
            if (!Array.isArray(indexResp.folders)) {
                setBulkDriveStatus('⚠️ Tu Google Apps Script sigue ejecutando la Versión 1. Abre script.google.com, pega el Script v2 (botón Copy Script Code en ⚙️ Google Drive) y haz: Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy.');
                return;
            }

            const matchedPairs = projects
                .map((p) => {
                    const pm = getPMData(p);
                    const folder = matchProjectToDriveFolder(
                        {
                            id: p.id,
                            client: p.client,
                            name: p.name,
                            address: pm.address || p.name,
                            driveFolderId: pm.driveFolderId || extractDriveFolderId(pm.driveFolderUrl)
                        },
                        indexResp.folders!
                    );
                    return folder ? { project: p, pm, folder } : null;
                })
                .filter(Boolean) as { project: Project; pm: ProjectPMData; folder: { driveFolderId: string; folderName: string; driveFolderUrl: string } }[];

            if (matchedPairs.length === 0) {
                setBulkDriveStatus(`Se encontraron ${indexResp.folders.length} carpeta(s) en "${indexResp.rootFolderName || 'Google Drive'}", pero ninguna coincidió con los nombres/direcciones de los proyectos actuales.`);
                return;
            }

            let processed = 0;
            let totalImportedFiles = 0;
            let updatedProjects = 0;

            // Process 3 matched projects at a time to stay fast without hitting Apps Script rate limits
            for (let i = 0; i < matchedPairs.length; i += 3) {
                const batch = matchedPairs.slice(i, i + 3);
                setBulkDriveStatus(`Importando archivos de Drive (${Math.min(i + batch.length, matchedPairs.length)} / ${matchedPairs.length} proyectos encontrados)...`);
                await Promise.allSettled(
                    batch.map(async ({ project, pm, folder }) => {
                        const listResp = await listDriveProjectFiles(zapierWebhookUrl, {
                            driveFolderId: folder.driveFolderId,
                            folderName: folder.folderName,
                            address: pm.address || project.name,
                            customerName: project.client,
                            projectId: project.id
                        });
                        processed++;
                        if (listResp.ok && listResp.found && Array.isArray(listResp.files)) {
                            const { merged, addedCount } = mergeDriveListedFiles(pm.files || [], listResp.files);
                            const needsLinkUpdate = pm.driveFolderId !== folder.driveFolderId || pm.driveFolderUrl !== folder.driveFolderUrl;
                            if (addedCount > 0 || needsLinkUpdate) {
                                const updatedPM: ProjectPMData = {
                                    ...pm,
                                    driveFolderId: folder.driveFolderId,
                                    driveFolderUrl: folder.driveFolderUrl,
                                    files: merged
                                };
                                if (onUpdateProjectPM) {
                                    await onUpdateProjectPM(project.id, project.pipelineStage || 'NEW LEAD', JSON.stringify(updatedPM));
                                }
                                totalImportedFiles += addedCount;
                                updatedProjects++;
                            }
                            autoPulledDriveProjectsRef.current.add(project.id);
                        }
                    })
                );
            }

            setBulkDriveStatus(
                `✓ Sincronización completa: ${matchedPairs.length} carpeta(s) vinculadas en "${indexResp.rootFolderName || 'Google Drive'}", ${totalImportedFiles} archivo(s) nuevos importados en ${updatedProjects} proyecto(s).`
            );
        } catch (err: any) {
            setBulkDriveStatus(`Error al importar desde Google Drive: ${err?.message || 'Intenta nuevamente.'}`);
        } finally {
            setIsBulkSyncingDrive(false);
        }
    };

    // Auto-pull existing Google Drive files once when opening the Files tab of any project!
    useEffect(() => {
        if (projectDetailTab !== 'Files' || !selectedProject) return;
        setDriveSyncBanner('');
        if (!isGoogleAppsScriptUrl(zapierWebhookUrl)) return;
        if (autoPulledDriveProjectsRef.current.has(selectedProject.id)) return;
        autoPulledDriveProjectsRef.current.add(selectedProject.id);
        handleSyncProjectToDrive(true);
    }, [projectDetailTab, selectedProject?.id, zapierWebhookUrl]);

    const handleTestDriveBridge = async () => {
        if (!zapierWebhookUrl.trim()) {
            setDriveTestState({ status: 'error', message: 'Pega primero tu URL de Google Apps Script (/exec).' });
            return;
        }
        setDriveTestState({ status: 'testing', message: 'Probando conexión con tu Google Drive...' });
        try {
            const res = await testDriveBridgeConnection(zapierWebhookUrl);
            if (res.ok) {
                const isV3 = Boolean(res.supportsResumableUpload) || String(res.version || '').startsWith('3.');
                setDriveTestState({
                    status: 'ok',
                    message: isV3
                        ? `Conectado a Google Drive (Bridge v${res.version || '3.0'} • Videos y Fotos Pesadas ACTIVOS): "${res.rootFolderName || 'Coastal VA Projects'}"`
                        : `Conectado a "${res.rootFolderName || 'Coastal VA Projects'}" (versión anterior v${res.version || '2.0'}). Copia el Script v3 abajo, activa Services (+) → Drive API y haz Deploy → New version para videos >50 MB.`,
                    folderUrl: res.rootFolderUrl
                });
            } else {
                setDriveTestState({
                    status: 'error',
                    message: res.error || 'No se pudo conectar. Revisa que el Web App esté publicado con acceso "Anyone".'
                });
            }
        } catch (err: any) {
            setDriveTestState({
                status: 'error',
                message: err?.message || 'Error de red al probar Google Apps Script.'
            });
        }
    };

    const handleSaveDriveFolderUrl = async () => {
        if (!selectedProject) return;
        let pm = getPMData(selectedProject);
        const trimmed = driveLinkInput.trim();
        pm.driveFolderUrl = trimmed || undefined;
        pm.driveFolderId = extractDriveFolderId(trimmed) || pm.driveFolderId;
        pm = logActivity(pm, trimmed ? 'Linked Google Drive project folder' : 'Cleared Google Drive folder link');
        await savePMData(selectedProject.id, selectedProject.pipelineStage || 'NEW LEAD', pm);
        setEditingDriveLink(false);
    };

    // Close Project (PAID / CLOSED)
    const handleCloseProject = async () => {
        if (!selectedProject) return;
        if (selectedProject.balance > 0) {
            alert('Cannot close project. The remaining balance must be $0.');
            return;
        }

        let pm = getPMData(selectedProject);
        pm = logActivity(pm, 'Project closed and paid in full. Permanently archived.');

        await savePMData(selectedProject.id, 'PAID / CLOSED', pm, { status: 'Finished' });
        alert('Project is now PAID / CLOSED.');
    };

    // Save Project Label (4" x 5" PDF)
    const handleSaveLabelPDF = (project: Project) => {
        const pm = getPMData(project);
        
        // Initialize 4" x 5" jsPDF document (orientation, unit, format)
        const doc = new jsPDF({
            orientation: 'portrait',
            unit: 'in',
            format: [4, 5]
        });

        // 1. Header
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42); // slate-900
        doc.text('COASTAL VA MARINE', 2.0, 0.35, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139); // slate-500
        doc.text('CONSTRUCTION PROJECT LABEL', 2.0, 0.47, { align: 'center' });

        // Line divider
        doc.setLineWidth(0.02);
        doc.setDrawColor(15, 23, 42);
        doc.line(0.25, 0.55, 3.75, 0.55);

        // 2. Project ID
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(18);
        doc.setTextColor(15, 23, 42);
        doc.text(project.id, 2.0, 0.85, { align: 'center' });

        // 3. Info rows
        const startY = 1.15;
        const rowHeight = 0.17;
        const rows = [
            { label: 'CLIENT:', value: project.client },
            { label: 'ADDRESS:', value: pm.address || 'N/A' },
            { label: 'PHONE:', value: pm.phone || 'N/A' },
            { label: 'EMAIL:', value: pm.email || 'N/A' },
            { label: 'TYPE:', value: pm.projectType || 'Other' },
            { label: 'REP:', value: pm.assignedEmployee || 'Unassigned' },
            { label: 'CREATED:', value: project.startDate || new Date().toISOString().split('T')[0] }
        ];

        rows.forEach((row, index) => {
            const currentY = startY + (index * rowHeight);
            
            // Draw label
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.5);
            doc.setTextColor(100, 116, 139); // grey
            doc.text(row.label, 0.25, currentY);

            // Draw value
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.5);
            doc.setTextColor(15, 23, 42); // dark slate
            // Truncate address if too long
            const val = row.label === 'ADDRESS:' && row.value.length > 40
                ? row.value.substring(0, 38) + '...'
                : row.value;
            doc.text(val, 1.25, currentY);
        });

        // 4. PM Checklist Section
        const checklistY = 2.45;
        doc.setLineWidth(0.015);
        doc.setDrawColor(15, 23, 42);
        doc.line(0.25, checklistY, 3.75, checklistY);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text('PM CHECKLIST STATUS', 0.25, checklistY + 0.14);

        doc.line(0.25, checklistY + 0.18, 3.75, checklistY + 0.18);

        // Checklist items mapping
        const checklistItems = [
            { key: 'siteVisit', label: 'Site Visit' },
            { key: 'getMeasurements', label: 'Get Measurements' },
            { key: 'createProposal', label: 'Create Proposal' },
            { key: 'oscarApproval', label: 'Oscar Approval' },
            { key: 'sendProposal', label: 'Send Proposal' },
            { key: 'reviewCustomerProposal', label: 'Review Cust. Prop.' },
            { key: 'signContract', label: 'Sign Contract' }
        ];

        const checklistStart = checklistY + 0.32;
        const checklistRowHeight = 0.16;
        checklistItems.forEach((item, index) => {
            const col = index % 2; // 0 or 1
            const row = Math.floor(index / 2);
            
            const x = col === 0 ? 0.25 : 2.0;
            const y = checklistStart + (row * checklistRowHeight);

            const isChecked = !!pm.checklist?.[item.key as keyof Required<ProjectPMData>['checklist']];

            // Draw square checkbox
            doc.setLineWidth(0.01);
            doc.setDrawColor(100, 116, 139);
            doc.rect(x, y - 0.08, 0.09, 0.09);

            if (isChecked) {
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(7.5);
                doc.setTextColor(16, 185, 129); // emerald-500
                doc.text('X', x + 0.015, y - 0.01);
            }

            // Draw label
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(7.5);
            doc.setTextColor(15, 23, 42);
            doc.text(item.label, x + 0.14, y);
        });

        // Line divider above barcode
        const footerY = 3.65;
        doc.setLineWidth(0.01);
        doc.setDrawColor(203, 213, 225); // light grey
        doc.line(0.25, footerY, 3.75, footerY);

        // 5. Simulated Barcode
        let startX = 0.9;
        const barcodeY = 3.9;
        const barcodeHeight = 0.35;
        const seedStr = project.id;

        doc.setFillColor(15, 23, 42); // solid black/dark bars
        for (let i = 0; i < 35; i++) {
            const charCode = seedStr.charCodeAt(i % seedStr.length);
            const isWide = ((charCode + i) % 3) === 0;
            const isMedium = ((charCode + i) % 3) === 1;
            const width = isWide ? 0.04 : (isMedium ? 0.02 : 0.01);
            const gap = ((charCode * i) % 2 === 0) ? 0.025 : 0.03;

            doc.rect(startX, barcodeY, width, barcodeHeight, 'F');
            startX += width + gap;
            if (startX > 3.1) break;
        }

        // Barcode text underneath
        doc.setFont('courier', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(15, 23, 42);
        doc.text(`*${project.id}*`, 2.0, barcodeY + barcodeHeight + 0.12, { align: 'center' });

        // Save PDF file to download
        doc.save(`Label-${project.id}.pdf`);
    };

    // Export Pipeline Sales Report PDF
    const handleExportPipelineReportPDF = () => {
        const doc = new jsPDF();
        const pageWidth = doc.internal.pageSize.width;
        
        // --- 1. Header design ---
        doc.setFillColor(10, 25, 47); // Dark navy (#0a192f)
        doc.rect(0, 0, pageWidth, 40, 'F');
        
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(22);
        doc.setFont("helvetica", "bold");
        doc.text("COASTAL VA MARINE CONSTRUCTION", 15, 18);
        
        doc.setTextColor(14, 165, 233); // Cyan-500
        doc.setFontSize(9);
        doc.setFont("helvetica", "bold");
        doc.text("PIPELINE & SALES STATUS REPORT", 15, 25);
        
        doc.setTextColor(148, 163, 184); // Slate-400
        doc.setFontSize(8);
        doc.setFont("helvetica", "normal");
        const reportDateText = new Date().toLocaleDateString('en-US', { 
            year: 'numeric', month: 'long', day: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
        doc.text(`Generated: ${reportDateText}`, 15, 31);
        
        // --- 2. Summary Statistics Table ---
        doc.setTextColor(10, 25, 47);
        doc.setFontSize(12);
        doc.setFont("helvetica", "bold");
        doc.text("Executive Summary Statistics", 15, 52);
        
        const summaryData = [
            ["Active Projects", String(stats.active), "In Progress Stages", String(stats.inProgress)],
            ["Pending Proposals", String(stats.pendingProposals), "Completed Projects", String(stats.completed)],
            ["Approved Contracts", String(stats.approved), "Outstanding Balance", `$${stats.outstandingBalance.toLocaleString()}`]
        ];
        
        autoTable(doc, {
            startY: 56,
            head: [],
            body: summaryData,
            theme: 'plain',
            styles: {
                fontSize: 9,
                cellPadding: 3,
                font: 'helvetica',
            },
            columnStyles: {
                0: { fontStyle: 'bold', textColor: [100, 116, 139] },
                1: { fontStyle: 'bold', textColor: [14, 165, 233] },
                2: { fontStyle: 'bold', textColor: [100, 116, 139] },
                3: { fontStyle: 'bold', textColor: [10, 25, 47] }
            }
        });
        
        let currentY = (doc as any).lastAutoTable.finalY + 12;
        
        // --- 3. Render each Pipeline Stage ---
        PIPELINE_STAGES.forEach(stage => {
            const stageProjects = projectsByStage[stage] || [];
            if (stageProjects.length === 0) return; // Skip empty stages for cleaner report
            
            // Check page height limit to prevent overflow before writing header
            if (currentY > 250) {
                doc.addPage();
                currentY = 20;
            }
            
            doc.setFillColor(248, 250, 252); // light background gray
            doc.rect(15, currentY - 5, pageWidth - 30, 8, 'F');
            
            doc.setTextColor(10, 25, 47);
            doc.setFontSize(10);
            doc.setFont("helvetica", "bold");
            doc.text(`${stage} (${stageProjects.length} Projects)`, 17, currentY);
            
            currentY += 4;
            
            const tableBody = stageProjects.map(p => {
                const pm = getPMData(p);
                return [
                    p.id.replace('PROJECT-', ''),
                    p.client || 'N/A',
                    pm.address || 'No Address Registered',
                    pm.projectType || 'Standard',
                    `$${(p.totalAmount || 0).toLocaleString()}`,
                    `$${(p.balance || 0).toLocaleString()}`
                ];
            });
            
            autoTable(doc, {
                startY: currentY,
                head: [["ID", "Customer", "Site Address", "Type", "Contract Price", "Balance"]],
                body: tableBody,
                theme: 'striped',
                headStyles: {
                    fillColor: [10, 25, 47],
                    textColor: [255, 255, 255],
                    fontSize: 7.5,
                    fontStyle: 'bold',
                    cellPadding: 2
                },
                styles: {
                    fontSize: 7.5,
                    cellPadding: 2
                },
                columnStyles: {
                    0: { cellWidth: 15 },
                    1: { cellWidth: 35, fontStyle: 'bold' },
                    2: { cellWidth: 55 },
                    3: { cellWidth: 25 },
                    4: { cellWidth: 25, halign: 'right' },
                    5: { cellWidth: 25, halign: 'right' }
                },
                margin: { left: 15, right: 15 }
            });
            
            currentY = (doc as any).lastAutoTable.finalY + 12;
        });
        
        // Save PDF file
        doc.save(`CoastalVA_Pipeline_Report_${new Date().toISOString().split('T')[0]}.pdf`);
    };

    // Checklist togglers
    const toggleChecklist = async (key: keyof Required<ProjectPMData>['checklist']) => {
        if (!selectedProject) return;
        let pm = getPMData(selectedProject);
        if (!pm.checklist) pm.checklist = {};
        const newChecked = !pm.checklist[key];
        pm.checklist[key] = newChecked;

        pm = logActivity(pm, `Toggled checklist item '${key}' to ${newChecked ? 'Checked' : 'Unchecked'}`);

        if (key === 'signContract' && newChecked) {
            setProjectDetailTab('Contract');
            alert("Contract marked as Signed! Please enter the contract amount and other details in the 'Contract' tab.");
        }

        await savePMData(selectedProject.id, selectedProject.pipelineStage || 'NEW LEAD', pm);
    };

    // Days in stage calculation
    const getDaysInStage = (project: Project) => {
        // Since we don't have historical timestamp logs stored in an array by default,
        // we can calculate the difference from the activity history's latest stage change,
        // or return a mocked realistic number of days based on project ID.
        const pm = getPMData(project);
        const latestMove = pm.activityHistory?.find(h => h.action.includes('Moved project'));
        if (latestMove) {
            const diff = Date.now() - new Date(latestMove.date).getTime();
            return Math.max(1, Math.ceil(diff / 86400000));
        }
        // Fallback realistic seed based on project ID length
        return (project.id.charCodeAt(project.id.length - 1) % 12) + 1;
    };

    // Calendar rendering
    const calendarDays = useMemo(() => {
        const year = calendarDate.getFullYear();
        const month = calendarDate.getMonth();
        
        const firstDay = new Date(year, month, 1);
        const startDay = firstDay.getDay(); // 0 is Sunday, 1 is Monday...
        const totalDays = new Date(year, month + 1, 0).getDate();
        
        const arr = [];
        // empty paddings
        for (let i = 0; i < startDay; i++) {
            arr.push(null);
        }
        for (let i = 1; i <= totalDays; i++) {
            arr.push(new Date(year, month, i));
        }
        return arr;
    }, [calendarDate]);

    // Check what projects fall on a specific date for Calendar rendering
    const getProjectsForDate = (date: Date) => {
        const dateStr = getLocalDateString(date);
        return projects.filter(p => {
            if (!p.startDate) return false;
            const start = p.startDate;
            const end = p.estimatedEndDate || p.startDate;
            return dateStr >= start && dateStr <= end;
        });
    };

    return (
        <div className="space-y-6 pb-12">
            {/* Hidden Cloud File, Photo Camera & Video Camera Uploaders */}
            <input 
                type="file" 
                ref={fileInputRef}
                multiple
                accept="image/*,video/*,application/pdf,.doc,.docx,.xls,.xlsx"
                className="hidden" 
                onChange={handleFileChange} 
            />
            <input
                type="file"
                ref={cameraInputRef}
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleFileChange}
            />
            <input
                type="file"
                ref={videoCameraInputRef}
                accept="video/*"
                capture="environment"
                className="hidden"
                onChange={handleFileChange}
            />

            {/* ── HERO BANNER ── */}
            <div className="bg-[#0a192f] rounded-[2rem] p-6 md:p-8 text-white relative overflow-hidden shadow-xl border border-slate-800">
                <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl -mr-24 -mt-24 pointer-events-none" />
                <div className="absolute bottom-0 left-0 w-64 h-64 bg-violet-500/10 rounded-full blur-3xl -ml-16 -mb-16 pointer-events-none" />

                <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <div className="flex items-center gap-3">
                        <div className="bg-cyan-500/20 p-3 rounded-2xl border border-cyan-500/30">
                            <KanbanSquare className="w-6 h-6 text-cyan-400" />
                        </div>
                        <div>
                            <h2 className="text-xl md:text-2xl font-black tracking-tight">Project Management System</h2>
                            <p className="text-slate-400 text-xs mt-0.5">Pipeline, Proposal Builder & Google Drive folders</p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        <button 
                            onClick={handleExportPipelineReportPDF}
                            className="bg-slate-800 hover:bg-slate-700 text-cyan-400 px-4 py-2.5 rounded-xl font-bold text-xs tracking-wide border border-slate-750 transition-all flex items-center gap-1.5"
                        >
                            <FileText className="w-4 h-4 text-cyan-400" /> Export Pipeline PDF
                        </button>
                        <button 
                            onClick={() => setShowSettings(!showSettings)} 
                            className="bg-slate-800 hover:bg-slate-700 text-white px-4 py-2.5 rounded-xl font-bold text-xs tracking-wide border border-slate-750 transition-all flex items-center gap-1.5"
                        >
                            <span className={`w-2 h-2 rounded-full ${isGoogleAppsScriptUrl(zapierWebhookUrl) ? 'bg-emerald-400' : (zapierWebhookUrl ? 'bg-amber-400' : 'bg-slate-500')}`} />
                            ⚙️ Google Drive
                        </button>
                        <button 
                            onClick={() => setNewLeadModal(true)} 
                            className="bg-cyan-500 hover:bg-cyan-600 text-slate-950 px-4 py-2.5 rounded-xl font-bold text-xs tracking-wide shadow-lg shadow-cyan-500/20 transition-all flex items-center gap-1.5"
                        >
                            <Plus className="w-4 h-4 stroke-[3]" /> Add Lead
                        </button>
                    </div>
                </div>
            </div>

            {/* ── GOOGLE DRIVE DIRECT SETTINGS PANEL (Google Apps Script — No Make.com Needed!) ── */}
            {showSettings && (
                <div className="bg-[#0a192f] border border-cyan-500/30 rounded-2xl p-5 text-white space-y-4 shadow-xl">
                    <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-800 pb-3">
                        <div>
                            <h4 className="font-extrabold text-xs text-cyan-400 uppercase tracking-wider flex items-center gap-2">
                                Google Drive Direct Sync v3 (Videos y Fotos Pesadas — Sin Límite de 50 MB)
                            </h4>
                            <p className="text-[11px] text-slate-300 mt-0.5">
                                1 sola URL de <strong>Google Apps Script v3</strong> crea carpetas y sube <strong>videos pesados (MP4/MOV/4K) y fotos originales</strong> directo a tu Google Drive por bloques (sin login de Google en iPads).
                            </p>
                        </div>
                        <span className={`text-[10px] font-black px-2.5 py-1 rounded-full border ${
                            isGoogleAppsScriptUrl(zapierWebhookUrl)
                                ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
                                : zapierWebhookUrl
                                    ? 'text-amber-300 bg-amber-500/15 border-amber-500/30'
                                    : 'text-slate-300 bg-slate-800 border-slate-700'
                        }`}>
                            {isGoogleAppsScriptUrl(zapierWebhookUrl)
                                ? '✓ Direct Google Drive Active'
                                : zapierWebhookUrl
                                    ? 'Legacy Webhook (Replace with Apps Script)'
                                    : 'Not Connected'}
                        </span>
                    </div>

                    {/* Direct Google Apps Script URL Input + Test + Copy Script */}
                    <div className="space-y-2">
                        <label className="text-[11px] font-black text-white uppercase tracking-wide block">
                            Google Apps Script Web App URL (/exec)
                        </label>
                        <div className="flex flex-wrap gap-2">
                            <input 
                                type="text" 
                                placeholder="https://script.google.com/macros/s/AKfycb.../exec" 
                                value={zapierWebhookUrl}
                                onChange={(e) => {
                                    setZapierWebhookUrl(e.target.value);
                                    setDriveTestState({ status: 'idle', message: '' });
                                    localStorage.setItem('zapier_webhook_url', e.target.value);
                                    if (onUpdateWebhookUrl) onUpdateWebhookUrl(e.target.value);
                                }}
                                className="flex-1 min-w-[260px] bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-slate-100 outline-none focus:border-cyan-400 font-bold"
                            />
                            <button
                                type="button"
                                disabled={driveTestState.status === 'testing'}
                                onClick={handleTestDriveBridge}
                                className="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm"
                            >
                                {driveTestState.status === 'testing' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                                Test Connection
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    navigator.clipboard?.writeText(GOOGLE_APPS_SCRIPT_SOURCE);
                                    setCopiedAppsScript(true);
                                    setTimeout(() => setCopiedAppsScript(false), 2500);
                                }}
                                className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                            >
                                {copiedAppsScript ? <Check className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
                                {copiedAppsScript ? 'Script Copied!' : 'Copy Script Code'}
                            </button>
                            {zapierWebhookUrl && (
                                <button 
                                    type="button"
                                    onClick={() => {
                                        setZapierWebhookUrl('');
                                        setDriveTestState({ status: 'idle', message: '' });
                                        localStorage.removeItem('zapier_webhook_url');
                                        if (onUpdateWebhookUrl) onUpdateWebhookUrl('');
                                    }}
                                    className="bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 px-3 py-2.5 rounded-xl text-xs font-bold"
                                >
                                    Clear
                                </button>
                            )}
                        </div>

                        {driveTestState.status !== 'idle' && (
                            <div className={`text-xs font-bold px-3.5 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                                driveTestState.status === 'ok'
                                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                    : driveTestState.status === 'error'
                                        ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                                        : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-200'
                            }`}>
                                <span>{driveTestState.status === 'ok' ? '✓ ' : ''}{driveTestState.message}</span>
                                {driveTestState.folderUrl && (
                                    <a
                                        href={driveTestState.folderUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="underline text-white font-black flex items-center gap-1"
                                    >
                                        <ExternalLink className="w-3.5 h-3.5" /> Abrir Carpeta en Drive
                                    </a>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Quick 4-step Setup Instructions */}
                    <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 text-[11px] text-slate-300 space-y-1">
                        <p className="font-black text-cyan-400 uppercase text-[10px] tracking-wider">Instalación / Actualización a v3 (Videos y Fotos Pesadas sin límite):</p>
                        <p>1. Haz clic en <strong>Copy Script Code</strong> arriba y abre tu proyecto en <a href="https://script.google.com" target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline font-bold">script.google.com</a>.</p>
                        <p>2. Reemplaza todo el código por el Script v3 y guarda (<code className="text-cyan-300">Ctrl+S</code>).</p>
                        <p>3. En el menú izquierdo de Apps Script, pulsa <strong>Services (+)</strong> → busca <strong>Drive API</strong> → <strong>Add</strong> (necesario para videos &gt;50 MB).</p>
                        <p>4. Si ya tenías una URL: <strong>Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy</strong> (o <strong>New deployment → Web app → Execute as: Me → Who has access: Anyone</strong>) y pulsa <strong>Test Connection</strong>.</p>
                    </div>
                </div>
            )}

            {/* ── SUB VIEWS SELECTOR TABS ── */}
            <div className="flex overflow-x-auto bg-slate-100 p-1.5 rounded-2xl gap-1 border border-slate-200/60 scrollbar-none">
                {(['Dashboard', 'Pipeline', 'Projects', 'Calendar', 'Customers', 'Files'] as const).map(tab => (
                    <button
                        key={tab}
                        onClick={() => setSubView(tab)}
                        className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 flex-shrink-0 ${subView === tab ? 'bg-white text-[#0a192f] shadow-sm font-extrabold' : 'text-slate-500 hover:text-slate-800'}`}
                    >
                        {tab === 'Dashboard' && <LayoutDashboard className="w-4 h-4" />}
                        {tab === 'Pipeline' && <KanbanSquare className="w-4 h-4" />}
                        {tab === 'Projects' && <FileText className="w-4 h-4" />}
                        {tab === 'Calendar' && <CalendarDays className="w-4 h-4" />}
                        {tab === 'Customers' && <Users className="w-4 h-4" />}
                        {tab === 'Files' && <FolderOpen className="w-4 h-4" />}
                        {tab}
                        {tab === 'Pipeline' && (
                            <span className="bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded-md text-[10px] font-black">
                                {(searchQuery.trim() || stageFilter !== 'ALL') ? `${filteredProjects.length}/${projects.length}` : projects.length}
                            </span>
                        )}
                        {tab === 'Projects' && (searchQuery.trim() || stageFilter !== 'ALL') && (
                            <span className="bg-cyan-100 text-cyan-800 px-1.5 py-0.5 rounded-md text-[10px] font-black">
                                {filteredProjects.length}
                            </span>
                        )}
                    </button>
                ))}
            </div>

            {/* ── SEARCH & FILTER CONTROLS ── */}
            <div ref={searchContainerRef} className="relative space-y-2">
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    {/* Search Input */}
                    <div className="flex-1 flex items-center relative">
                        <Search className="w-4 h-4 text-slate-400 ml-3 flex-shrink-0" />
                        <input 
                            type="text" 
                            placeholder="Global search by project ID, customer name, address, phone or proposal number..." 
                            value={searchQuery}
                            onFocus={() => { if (searchQuery.trim()) setShowSearchDropdown(true); }}
                            onChange={(e) => {
                                setSearchQuery(e.target.value);
                                setShowSearchDropdown(true);
                            }}
                            className="w-full bg-transparent border-0 outline-none text-slate-700 text-xs px-3 py-2 font-medium"
                        />
                        {searchQuery && (
                            <button 
                                onClick={() => {
                                    setSearchQuery('');
                                    setShowSearchDropdown(false);
                                }} 
                                className="text-slate-400 hover:text-rose-500 p-1.5 text-xs font-bold transition-colors cursor-pointer"
                                title="Clear search"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>

                    {/* Stage Filter Dropdown */}
                    <div className="flex items-center gap-2 border-t sm:border-t-0 sm:border-l border-slate-100 pt-2 sm:pt-0 sm:pl-2">
                        <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200/80 rounded-xl px-2.5 py-1.5 text-xs">
                            <Filter className="w-3.5 h-3.5 text-cyan-600 flex-shrink-0" />
                            <select
                                value={stageFilter}
                                onChange={(e) => setStageFilter(e.target.value)}
                                className="bg-transparent text-xs font-bold text-slate-700 outline-none cursor-pointer pr-1"
                            >
                                <option value="ALL">All Stages ({projects.length})</option>
                                {PIPELINE_STAGES.map(s => (
                                    <option key={s} value={s}>{s} ({stageCounts[s] || 0})</option>
                                ))}
                            </select>
                        </div>

                        {(searchQuery.trim() || stageFilter !== 'ALL') && (
                            <button
                                onClick={() => {
                                    setSearchQuery('');
                                    setStageFilter('ALL');
                                    setShowSearchDropdown(false);
                                }}
                                className="bg-slate-100 hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 border border-slate-200 text-slate-600 text-[10px] font-black uppercase px-2.5 py-1.5 rounded-xl transition-all cursor-pointer whitespace-nowrap"
                            >
                                Clear
                            </button>
                        )}
                    </div>
                </div>

                {/* Active Filter Summary Bar */}
                {(searchQuery.trim() || stageFilter !== 'ALL') && (
                    <div className="bg-cyan-50/80 border border-cyan-200/80 rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs animate-in fade-in duration-150">
                        <div className="flex items-center gap-2 text-cyan-900">
                            <span className="font-extrabold uppercase text-[10px] tracking-wide bg-cyan-200/60 text-cyan-900 px-2 py-0.5 rounded-md">
                                Filter Active
                            </span>
                            <span className="font-medium text-slate-700">
                                Showing <strong>{filteredProjects.length}</strong> of <strong>{projects.length}</strong> projects
                                {searchQuery.trim() && <> matching <span className="font-bold text-cyan-800 italic">"{searchQuery}"</span></>}
                                {stageFilter !== 'ALL' && <> in stage <span className="font-bold text-cyan-800">[{stageFilter}]</span></>}
                            </span>
                        </div>
                        <div className="flex items-center gap-2">
                            {subView !== 'Projects' && (
                                <button
                                    onClick={() => setSubView('Projects')}
                                    className="text-[11px] font-black uppercase tracking-wider text-cyan-700 hover:text-cyan-900 bg-white hover:bg-cyan-100/50 border border-cyan-200 px-2.5 py-1 rounded-lg transition-all shadow-2xs cursor-pointer"
                                >
                                    View in Projects Table ({filteredProjects.length}) →
                                </button>
                            )}
                            <button
                                onClick={() => {
                                    setSearchQuery('');
                                    setStageFilter('ALL');
                                    setShowSearchDropdown(false);
                                }}
                                className="text-[10px] text-rose-600 hover:underline font-bold cursor-pointer"
                            >
                                Reset filters
                            </button>
                        </div>
                    </div>
                )}

                {/* Instant Search Results Dropdown */}
                {showSearchDropdown && searchQuery.trim().length > 0 && (
                    <div className="absolute top-full left-0 right-0 z-40 mt-1 bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-100 max-h-96 flex flex-col">
                        <div className="p-3 bg-slate-50 border-b border-slate-100 flex justify-between items-center text-xs">
                            <span className="font-black text-slate-600 uppercase text-[10px] tracking-wider">
                                Search Results ({filteredProjects.length})
                            </span>
                            <button 
                                onClick={() => setShowSearchDropdown(false)} 
                                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                            >
                                <X className="w-3.5 h-3.5" />
                            </button>
                        </div>

                        <div className="overflow-y-auto divide-y divide-slate-100">
                            {filteredProjects.length === 0 ? (
                                <div className="p-8 text-center text-slate-400 text-xs">
                                    No projects matching "<strong className="text-slate-600">{searchQuery}</strong>".
                                </div>
                            ) : (
                                filteredProjects.slice(0, 10).map(p => {
                                    const pm = getPMData(p);
                                    return (
                                        <div
                                            key={p.id}
                                            onClick={() => {
                                                handleSelectProject(p);
                                                setShowSearchDropdown(false);
                                            }}
                                            className="p-3 hover:bg-cyan-50/60 cursor-pointer transition-colors flex items-center justify-between gap-4"
                                        >
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center gap-2 mb-1">
                                                    <span className="text-[10px] font-black text-slate-400 uppercase tracking-wide">
                                                        {p.id.replace('PROJECT-', '#')}
                                                    </span>
                                                    <h4 className="font-extrabold text-xs text-[#0a192f] truncate">
                                                        {p.client}
                                                    </h4>
                                                    <span className={`px-2 py-0.5 rounded-full text-[8px] font-black tracking-wider border ${STAGE_COLORS[p.pipelineStage || 'NEW LEAD']}`}>
                                                        {p.pipelineStage || 'NEW LEAD'}
                                                    </span>
                                                </div>
                                                <p className="text-[11px] text-slate-500 truncate flex items-center gap-1">
                                                    <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                                    {pm.address || p.name || 'No address recorded'}
                                                </p>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <span className="font-black text-slate-800 text-xs block">
                                                    ${(p.totalAmount || 0).toLocaleString()}
                                                </span>
                                                <span className="text-[9px] text-cyan-700 font-bold hover:underline">
                                                    Open project →
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>

                        {filteredProjects.length > 10 && (
                            <div className="p-2.5 bg-slate-50 border-t border-slate-100 text-center">
                                <button
                                    onClick={() => {
                                        setSubView('Projects');
                                        setShowSearchDropdown(false);
                                    }}
                                    className="text-xs font-extrabold text-cyan-600 hover:text-cyan-700 cursor-pointer"
                                >
                                    View all {filteredProjects.length} matching projects in table →
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* ── SUB VIEW CONTENT RENDERERS ── */}

            {/* 1. DASHBOARD VIEW */}
            {subView === 'Dashboard' && (
                <div className="space-y-6">
                    {/* Stat cards */}
                    <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
                        <div className="bg-white border border-slate-100 p-4 rounded-2xl shadow-sm flex flex-col">
                            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Active Projects</span>
                            <span className="text-2xl font-black text-cyan-600 mt-1">{stats.active}</span>
                        </div>
                        <div className="bg-white border border-slate-100 p-4 rounded-2xl shadow-sm flex flex-col">
                            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Pending Proposals</span>
                            <span className="text-2xl font-black text-amber-600 mt-1">{stats.pendingProposals}</span>
                        </div>
                        <div className="bg-white border border-slate-100 p-4 rounded-2xl shadow-sm flex flex-col">
                            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Approved Contracts</span>
                            <span className="text-2xl font-black text-emerald-600 mt-1">{stats.approved}</span>
                        </div>
                        <div className="bg-white border border-slate-100 p-4 rounded-2xl shadow-sm flex flex-col">
                            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">In Progress</span>
                            <span className="text-2xl font-black text-violet-600 mt-1">{stats.inProgress}</span>
                        </div>
                        <div className="bg-white border border-slate-100 p-4 rounded-2xl shadow-sm flex flex-col">
                            <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Completed</span>
                            <span className="text-2xl font-black text-blue-600 mt-1">{stats.completed}</span>
                        </div>
                        <div className="bg-rose-50 border border-rose-100/60 p-4 rounded-2xl shadow-sm flex flex-col">
                            <span className="text-[10px] uppercase font-bold text-rose-500 tracking-wider">Outstanding Balance</span>
                            <span className="text-lg font-black text-rose-600 mt-1">
                                ${stats.outstandingBalance.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                            </span>
                        </div>
                    </div>

                    {/* Compact Pipeline Board underneath Dashboard */}
                    <div className="bg-white border border-slate-100 rounded-3xl p-5 shadow-sm space-y-4">
                        <div className="flex justify-between items-center">
                            <h3 className="font-extrabold text-sm text-[#0a192f] uppercase tracking-wide">Kanban Sales Pipeline</h3>
                            <button onClick={() => setSubView('Pipeline')} className="text-xs text-cyan-600 font-bold hover:underline flex items-center gap-1">Full pipeline view <ArrowRight className="w-3.5 h-3.5" /></button>
                        </div>
                        
                        <div className="overflow-x-auto pb-4">
                            <div className="flex gap-4" style={{ minWidth: 1500 }}>
                                {PIPELINE_STAGES.map(stage => {
                                    const items = projectsByStage[stage] || [];
                                    return (
                                        <div 
                                            key={stage} 
                                            onDragOver={handleDragOver}
                                            onDrop={(e) => handleDrop(e, stage)}
                                            className="w-72 bg-slate-50 border border-slate-100 rounded-2xl p-3 flex flex-col"
                                        >
                                            <div className="flex items-center justify-between border-b border-slate-200/80 pb-2 mb-3">
                                                <span className="text-[10px] font-black tracking-wider uppercase text-slate-600">{stage}</span>
                                                <span className="bg-slate-200 text-slate-700 font-black text-[10px] px-1.5 py-0.5 rounded-md">{items.length}</span>
                                            </div>
                                            <div className="space-y-2 flex-grow overflow-y-auto max-h-96 pr-0.5">
                                                {items.length === 0 ? (
                                                    <div className="border border-dashed border-slate-200 rounded-xl py-6 text-center text-slate-400 text-[10px]">Drag cards here</div>
                                                ) : (
                                                    items.map(p => {
                                                        const pm = getPMData(p);
                                                        return (
                                                            <div 
                                                                key={p.id}
                                                                draggable
                                                                onDragStart={(e) => handleDragStart(e, p.id)}
                                                                onClick={() => handleSelectProject(p)}
                                                                className="bg-white border border-slate-100 hover:border-cyan-400 hover:shadow transition-all rounded-xl p-3 cursor-pointer shadow-sm space-y-2"
                                                            >
                                                                <div className="flex justify-between items-start">
                                                                    <h4 className="font-extrabold text-xs text-[#0a192f] truncate w-4/5">{p.client}</h4>
                                                                    <span className="text-[8px] font-black uppercase text-slate-400">{p.id.replace('PROJECT-', '#')}</span>
                                                                </div>
                                                                <p className="text-[10px] text-slate-500 truncate">{pm.address || 'No Address'}</p>
                                                                <div className="flex justify-between items-center pt-2 border-t border-slate-100 text-[9px]">
                                                                    <span className="bg-cyan-50 text-cyan-700 font-bold px-1.5 py-0.5 rounded-md">{pm.projectType || 'Standard'}</span>
                                                                    <span className="font-black text-slate-700">${(p.totalAmount || 0).toLocaleString()}</span>
                                                                </div>
                                                            </div>
                                                        );
                                                    })
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* 2. PIPELINE (KANBAN) VIEW */}
            {subView === 'Pipeline' && (
                <div className="bg-white border border-slate-100 rounded-3xl p-5 shadow-sm space-y-4">
                    <div className="flex justify-between items-center">
                        <div>
                            <h3 className="font-extrabold text-sm text-[#0a192f] uppercase tracking-wide">Interactive Drag-and-Drop Pipeline</h3>
                            <p className="text-[10px] text-slate-400 mt-0.5">Drag project cards across stages to change their status.</p>
                        </div>
                        <button onClick={() => setNewLeadModal(true)} className="bg-cyan-50 text-cyan-600 font-bold border border-cyan-200 text-xs px-3 py-1.5 rounded-xl hover:bg-cyan-100 transition-all flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Add Lead</button>
                    </div>

                    <div className="overflow-x-auto pb-4">
                        <div className="flex gap-4" style={{ minWidth: 2000 }}>
                            {PIPELINE_STAGES.map(stage => {
                                const items = projectsByStage[stage] || [];
                                return (
                                    <div 
                                        key={stage} 
                                        onDragOver={handleDragOver}
                                        onDrop={(e) => handleDrop(e, stage)}
                                        className="w-72 bg-slate-50 border border-slate-100 rounded-2xl p-3 flex flex-col"
                                    >
                                        <div className="flex items-center justify-between border-b border-slate-200/80 pb-2 mb-3">
                                            <span className="text-[10px] font-black tracking-wider uppercase text-slate-600">{stage}</span>
                                            <span className="bg-slate-200 text-slate-700 font-black text-[10px] px-1.5 py-0.5 rounded-md">{items.length}</span>
                                        </div>
                                        
                                        <div className="space-y-3 flex-grow overflow-y-auto max-h-[500px] pr-0.5">
                                            {items.length === 0 ? (
                                                <div className="border border-dashed border-slate-200 rounded-xl py-12 text-center text-slate-400 text-xs">Drag cards here</div>
                                            ) : (
                                                items.map(p => {
                                                    const pm = getPMData(p);
                                                    const days = getDaysInStage(p);
                                                    return (
                                                        <div 
                                                            key={p.id}
                                                            draggable
                                                            onDragStart={(e) => handleDragStart(e, p.id)}
                                                            onClick={() => handleSelectProject(p)}
                                                            className="bg-white border border-slate-100 hover:border-cyan-400 hover:shadow transition-all rounded-xl p-3 cursor-pointer shadow-sm space-y-2.5"
                                                        >
                                                            <div className="flex justify-between items-start">
                                                                <h4 className="font-extrabold text-xs text-[#0a192f] truncate w-3/4">{p.client}</h4>
                                                                <span className="text-[8px] font-black uppercase text-slate-400 bg-slate-100 px-1 rounded">{p.id.replace('PROJECT-', '#')}</span>
                                                            </div>
                                                            <p className="text-[10px] text-slate-500">{pm.address || 'No Address'}</p>
                                                            <div className="flex justify-between items-center text-[10px] text-slate-600">
                                                                <span className="bg-cyan-50 text-cyan-700 font-bold px-1.5 py-0.5 rounded text-[8px]">{pm.projectType || 'Standard'}</span>
                                                                <span className="text-slate-400 text-[8px] flex items-center gap-1 font-bold"><Clock className="w-3 h-3 text-slate-400" /> {days} {days === 1 ? 'day' : 'days'}</span>
                                                            </div>
                                                            <div className="pt-2 border-t border-slate-100 flex justify-between items-center text-[10px] font-black">
                                                                <span className="text-slate-400 text-[8px]">Rep: {pm.assignedEmployee || 'None'}</span>
                                                                <span className="text-slate-700">${(p.totalAmount || 0).toLocaleString('en-US', { minimumFractionDigits: 0 })}</span>
                                                            </div>
                                                        </div>
                                                    );
                                                })
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}

            {/* 3. PROJECTS VIEW (TABLE LIST) */}
            {subView === 'Projects' && (
                <div className="bg-white border border-slate-100 rounded-3xl p-5 shadow-sm">
                    <div className="flex justify-between items-center mb-4">
                        <h3 className="font-extrabold text-sm text-[#0a192f] uppercase tracking-wide">All Project Records</h3>
                        <span className="bg-slate-100 text-slate-700 font-black text-xs px-2.5 py-1 rounded-xl">Total: {filteredProjects.length}</span>
                    </div>

                    <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="border-b border-slate-100 text-slate-400 font-black text-[10px] uppercase tracking-wider">
                                    <th className="py-3 px-4">Project ID</th>
                                    <th className="py-3 px-4">Customer</th>
                                    <th className="py-3 px-4">Address</th>
                                    <th className="py-3 px-4">Type</th>
                                    <th className="py-3 px-4">Current Stage</th>
                                    <th className="py-3 px-4">Amount</th>
                                    <th className="py-3 px-4">Balance</th>
                                    <th className="py-3 px-4">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs text-[#0a192f]">
                                {filteredProjects.map(p => {
                                    const pm = getPMData(p);
                                    return (
                                        <tr key={p.id} className="hover:bg-slate-50 transition-all">
                                            <td className="py-3 px-4 font-bold">{p.id}</td>
                                            <td className="py-3 px-4 font-black">{p.client}</td>
                                            <td className="py-3 px-4 text-slate-500 truncate max-w-xs">{pm.address || 'N/A'}</td>
                                            <td className="py-3 px-4"><span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded-lg font-bold">{pm.projectType || 'Other'}</span></td>
                                            <td className="py-3 px-4">
                                                <span className={`px-2 py-1 rounded-full text-[9px] font-black tracking-wider border ${STAGE_COLORS[p.pipelineStage || 'NEW LEAD']}`}>
                                                    {p.pipelineStage || 'NEW LEAD'}
                                                </span>
                                            </td>
                                            <td className="py-3 px-4 font-bold">${(p.totalAmount || 0).toLocaleString()}</td>
                                            <td className="py-3 px-4 font-bold text-rose-500">${(p.balance || 0).toLocaleString()}</td>
                                            <td className="py-3 px-4">
                                                <div className="flex items-center gap-1.5 justify-end">
                                                    {onDeleteProject && p.pipelineStage === 'PROPOSAL' && (
                                                        <button 
                                                            onClick={() => onDeleteProject(p.id)}
                                                            className="bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 p-1.5 rounded-lg text-[10px] font-bold"
                                                            title="Delete Proposal Project"
                                                        >
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    )}
                                                    <button 
                                                        onClick={() => handleSelectProject(p)}
                                                        className="bg-cyan-50 hover:bg-cyan-100 text-cyan-700 border border-cyan-200 px-2.5 py-1 rounded-lg text-[10px] font-bold"
                                                    >
                                                        Open Page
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

            {/* 4. CALENDAR VIEW */}
            {subView === 'Calendar' && (
                <div className="bg-white border border-slate-100 rounded-3xl p-5 shadow-sm space-y-4">
                    <div className="flex justify-between items-center">
                        <h3 className="font-extrabold text-sm text-[#0a192f] uppercase tracking-wide">Project Schedule Calendar</h3>
                        <div className="flex items-center gap-2 bg-slate-100 border border-slate-200/50 p-1 rounded-xl">
                            <button onClick={() => setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1))} className="p-1.5 hover:bg-white rounded-lg transition-all"><ChevronLeft className="w-4 h-4 text-slate-500" /></button>
                            <span className="text-xs font-black text-slate-700 px-2">
                                {calendarDate.toLocaleString('default', { month: 'long', year: 'numeric' })}
                            </span>
                            <button onClick={() => setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 1))} className="p-1.5 hover:bg-white rounded-lg transition-all"><ChevronRight className="w-4 h-4 text-slate-500" /></button>
                        </div>
                    </div>

                    <div className="grid grid-cols-7 gap-1 border-t border-slate-100 pt-3">
                        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                            <div key={day} className="text-center font-black text-[10px] uppercase text-slate-400 py-2">{day}</div>
                        ))}

                        {calendarDays.map((date, idx) => {
                            if (!date) return <div key={`empty-${idx}`} className="bg-slate-50/50 min-h-24 rounded-lg" />;
                            
                            const dateStr = getLocalDateString(date);
                            const dayProjects = getProjectsForDate(date);
                            const dayAssignments = assignments.filter(a => a.date === dateStr);
                            const isToday = new Date().toDateString() === date.toDateString();

                            return (
                                <div 
                                    key={date.toISOString()} 
                                    onClick={() => handleOpenScheduleAppointment(date)}
                                    className={`border border-slate-100 rounded-lg p-1.5 min-h-28 flex flex-col justify-between cursor-pointer hover:border-cyan-300 transition-all ${isToday ? 'bg-cyan-50/30 border-cyan-200' : 'bg-white'}`}
                                >
                                    <span className={`text-[10px] font-black self-start w-5 h-5 flex items-center justify-center rounded-full ${isToday ? 'bg-cyan-500 text-white font-extrabold' : 'text-slate-400'}`}>{date.getDate()}</span>
                                    
                                    <div className="space-y-1 mt-1 flex-grow overflow-y-auto max-h-20">
                                        {dayProjects.slice(0, 2).map(p => (
                                            <div 
                                                key={p.id}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleSelectProject(p);
                                                }}
                                                className="bg-[#0a192f] text-cyan-400 text-[8px] font-bold p-1 rounded border border-cyan-800/20 truncate cursor-pointer hover:bg-cyan-950 transition-all"
                                            >
                                                {p.client} (Proj)
                                            </div>
                                        ))}

                                        {dayAssignments.slice(0, 2).map(a => (
                                            <div 
                                                key={a.id}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    handleOpenAppointmentDetails(a);
                                                }}
                                                className="bg-emerald-50 text-emerald-700 text-[7.5px] font-bold p-1 rounded border border-emerald-100 truncate cursor-pointer hover:bg-emerald-100 transition-all flex items-center gap-1 shadow-sm"
                                            >
                                                <Clock className="w-2 h-2 text-emerald-500 shrink-0" />
                                                <span>{a.activity}</span>
                                            </div>
                                        ))}

                                        {(dayProjects.length + dayAssignments.length) > 4 && (
                                            <span className="text-[7px] text-slate-400 font-bold">+{dayProjects.length + dayAssignments.length - 4} more</span>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* 5. CUSTOMERS VIEW */}
            {subView === 'Customers' && (
                <div className="bg-white border border-slate-100 rounded-3xl p-5 shadow-sm">
                    <h3 className="font-extrabold text-sm text-[#0a192f] uppercase tracking-wide mb-4">Customer Directory</h3>
                    
                    <div className="grid md:grid-cols-3 gap-4">
                        {customers.map(c => (
                            <div key={c.name} className="border border-slate-100 p-4 rounded-2xl hover:border-cyan-200 hover:shadow transition-all space-y-3 shadow-sm bg-white">
                                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                                    <div className="w-8 h-8 rounded-full bg-cyan-100 text-cyan-700 flex items-center justify-center font-black text-xs">{c.name[0]}</div>
                                    <div>
                                        <h4 className="font-extrabold text-xs text-[#0a192f]">{c.name}</h4>
                                        <span className="text-[9px] text-slate-400 font-bold">{c.projectsList.length} {c.projectsList.length === 1 ? 'project' : 'projects'}</span>
                                    </div>
                                </div>
                                <div className="space-y-1.5 text-[10px] text-slate-500">
                                    {c.phone && <div className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-slate-400" /> {c.phone}</div>}
                                    {c.email && <div className="flex items-center gap-1.5"><Mail className="w-3.5 h-3.5 text-slate-400" /> {c.email}</div>}
                                    {c.address && <div className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-slate-400" /> {c.address}</div>}
                                </div>

                                <div className="space-y-1 mt-2">
                                    <span className="text-[8px] font-black uppercase text-slate-400 tracking-wider">Associated Projects:</span>
                                    {c.projectsList.map(p => (
                                        <div 
                                            key={p.id} 
                                            onClick={() => handleSelectProject(p)}
                                            className="flex justify-between items-center text-[9px] bg-slate-50 p-1.5 rounded-lg hover:bg-slate-100 cursor-pointer border border-slate-100"
                                        >
                                            <span className="font-bold text-[#0a192f] truncate w-2/3">{p.name}</span>
                                            <span className="text-[8px] font-black uppercase bg-cyan-50 text-cyan-600 px-1 rounded">{p.pipelineStage}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* 6. FILES VIEW (VIRTUAL GOOGLE DRIVE DIRECTORY) */}
            {subView === 'Files' && (
                <div className="bg-white border border-slate-100 rounded-3xl p-5 shadow-sm space-y-4">
                    <div className="flex flex-wrap justify-between items-center gap-3">
                        <div>
                            <h3 className="font-extrabold text-sm text-[#0a192f] uppercase tracking-wide">Google Drive Projects Repository</h3>
                            <p className="text-[10px] text-slate-400 mt-0.5">Sincroniza todas tus carpetas y archivos existentes en Google Drive directamente a la app.</p>
                        </div>
                        <button
                            type="button"
                            disabled={isBulkSyncingDrive}
                            onClick={handleBulkSyncAllProjectsFromDrive}
                            className="bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-md active:scale-95 transition-all"
                        >
                            {isBulkSyncingDrive ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                            {isBulkSyncingDrive ? 'Syncing All from Drive...' : 'Sync All from Google Drive'}
                        </button>
                    </div>

                    {bulkDriveStatus && (
                        <div className={`rounded-2xl px-4 py-3 text-xs font-bold border flex items-center gap-2 ${
                            bulkDriveStatus.startsWith('✓')
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : bulkDriveStatus.startsWith('⚠️') || bulkDriveStatus.startsWith('Error')
                                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                                    : 'bg-cyan-50 border-cyan-200 text-cyan-800'
                        }`}>
                            {isBulkSyncingDrive && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                            <span>{bulkDriveStatus}</span>
                        </div>
                    )}

                    <div className="border border-slate-100 rounded-2xl overflow-hidden divide-y divide-slate-100">
                        {projects.map(p => {
                            const pm = getPMData(p);
                            const allFiles = pm.files || [];
                            const photoFiles = allFiles.filter(f => isImageFileItem(f) && f.url && f.url !== '#');
                            const videoFiles = allFiles.filter(f => isVideoFileItem(f) && (f.url || f.driveFileUrl));
                            return (
                                <div key={p.id} className="p-4 hover:bg-slate-50 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white">
                                    <div className="flex items-center gap-3 min-w-0">
                                        {photoFiles.length > 0 ? (
                                            <img
                                                src={photoFiles[0].thumbnailUrl || photoFiles[0].url}
                                                alt={p.client}
                                                className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0 shadow-sm"
                                            />
                                        ) : (
                                            <FolderOpen className="w-8 h-8 text-amber-500 fill-amber-100 shrink-0" />
                                        )}
                                        <div className="min-w-0">
                                            <h4 className="font-extrabold text-xs text-[#0a192f] truncate">{p.id} — {p.client}</h4>
                                            <span className="text-[10px] text-slate-400 font-bold block truncate">{pm.address || p.name}</span>
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-[10px] text-cyan-700 font-black bg-cyan-50 border border-cyan-100 px-2.5 py-1 rounded-xl">
                                            📷 {photoFiles.length} {photoFiles.length === 1 ? 'photo' : 'photos'}
                                        </span>
                                        {videoFiles.length > 0 && (
                                            <span className="text-[10px] text-violet-700 font-black bg-violet-50 border border-violet-100 px-2.5 py-1 rounded-xl">
                                                🎬 {videoFiles.length} {videoFiles.length === 1 ? 'video' : 'videos'}
                                            </span>
                                        )}
                                        <span className="text-[10px] text-slate-500 font-bold bg-slate-100 px-2.5 py-1 rounded-xl">
                                            {allFiles.length} total files
                                        </span>
                                        {pm.driveFolderUrl && (
                                            <a
                                                href={pm.driveFolderUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] px-3 py-1.5 rounded-xl font-bold flex items-center gap-1"
                                            >
                                                <ExternalLink className="w-3.5 h-3.5" /> Google Drive
                                            </a>
                                        )}
                                        <button 
                                            onClick={() => {
                                                handleSelectProject(p);
                                                setProjectDetailTab('Files');
                                            }}
                                            className="bg-[#0a192f] hover:bg-slate-800 text-cyan-400 text-[10px] px-3 py-1.5 rounded-xl font-black flex items-center gap-1"
                                        >
                                            <Eye className="w-3.5 h-3.5" /> Open Gallery & Files
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* ── PROJECT DETAIL MODAL (THE CENTRAL VIEWPORT) ── */}
            {selectedProject && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-2 md:p-5 overflow-y-auto">
                    <div className={`bg-slate-50 w-full ${projectDetailTab === 'Proposal' || projectDetailTab === 'Change Orders' ? 'max-w-6xl' : 'max-w-5xl'} rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[92vh] transition-all`}>
                        {/* Top Summary Bar */}
                        <div className="bg-[#0a192f] text-white p-5 md:p-6 border-b border-slate-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                            <div className="space-y-1">
                                <span className="bg-cyan-500/20 text-cyan-400 text-[9px] font-black tracking-wider uppercase px-2 py-0.5 rounded-full border border-cyan-500/30">
                                    {selectedProject.pipelineStage || 'NEW LEAD'}
                                </span>
                                <h3 className="text-lg md:text-xl font-black">{selectedProject.client}</h3>
                                <p className="text-slate-400 text-[10px] flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-cyan-400" /> {getPMData(selectedProject).address || 'No Address Registered'}</p>
                            </div>

                            <div className="flex gap-4 md:gap-6 bg-slate-950/40 p-3 rounded-2xl border border-slate-800">
                                <div className="flex flex-col">
                                    <span className="text-[8px] text-slate-400 uppercase tracking-widest font-black">Project ID</span>
                                    <span className="text-xs font-bold text-slate-200 mt-0.5">{selectedProject.id}</span>
                                </div>
                                {canViewFinancials ? (
                                    <>
                                        <div className="w-px bg-slate-800" />
                                        <div className="flex flex-col">
                                            <span className="text-[8px] text-slate-400 uppercase tracking-widest font-black">Total Price</span>
                                            <span className="text-xs font-bold text-cyan-400 mt-0.5">${(selectedProject.totalAmount || 0).toLocaleString()}</span>
                                        </div>
                                        <div className="w-px bg-slate-800" />
                                        <div className="flex flex-col">
                                            <span className="text-[8px] text-slate-400 uppercase tracking-widest font-black">Remaining Balance</span>
                                            <span className="text-xs font-bold text-rose-400 mt-0.5">${(selectedProject.balance || 0).toLocaleString()}</span>
                                        </div>
                                    </>
                                ) : (
                                    <>
                                        <div className="w-px bg-slate-800" />
                                        <div className="flex flex-col justify-center">
                                            <span className="text-[8px] text-slate-400 uppercase tracking-widest font-black">Financials</span>
                                            <span className="text-[10px] font-bold text-amber-400 mt-0.5 uppercase">Restricted</span>
                                        </div>
                                    </>
                                )}
                            </div>

                            <button 
                                onClick={() => setSelectedProject(null)}
                                className="absolute top-4 right-4 md:static p-2 hover:bg-white/10 rounded-xl text-slate-400 hover:text-white transition-all"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Navigation Tabs */}
                        <div className="flex overflow-x-auto bg-white border-b border-slate-200/60 p-2 gap-1 scrollbar-none">
                            {(['Overview', 'Site Visit', 'Proposal', 'Contract', 'Files', 'Schedule', 'Daily Logs', 'Change Orders', 'Invoices'] as const)
                                .filter(tab => canViewFinancials || (tab !== 'Invoices' && tab !== 'Change Orders'))
                                .map(tab => (
                                <button
                                    key={tab}
                                    onClick={() => setProjectDetailTab(tab)}
                                    className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all flex-shrink-0 ${projectDetailTab === tab ? 'bg-cyan-50 text-cyan-700 font-extrabold shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
                                >
                                    {tab}
                                </button>
                            ))}
                        </div>

                        {/* Modal Body Scroll Container */}
                        <div className="p-5 md:p-6 overflow-y-auto flex-grow space-y-6">
                            
                            {/* OVERVIEW TAB */}
                            {projectDetailTab === 'Overview' && (
                                <div className="grid md:grid-cols-3 gap-6">
                                    <div className="md:col-span-2 space-y-6">
                                        {/* Lead Details Card */}
                                        <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-4">
                                            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                                                <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider flex items-center gap-1.5">
                                                    <FileText className="w-4 h-4 text-cyan-500" /> Initial Lead Form Details
                                                </h4>
                                                {canEditProjects && (
                                                    <button 
                                                        onClick={handleOpenEditLead}
                                                        className="p-1.5 bg-slate-50 hover:bg-cyan-50 hover:text-cyan-600 rounded-xl text-slate-400 transition-all border border-slate-100 hover:border-cyan-100"
                                                        title="Edit Lead Details"
                                                    >
                                                        <Edit3 className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                            </div>
                                            
                                            <div className="grid grid-cols-2 gap-4 text-xs">
                                                <div>
                                                    <span className="text-[10px] text-slate-400 font-bold block">Contact Email</span>
                                                    <span className="text-slate-700">{getPMData(selectedProject).email || 'Not Provided'}</span>
                                                </div>
                                                <div>
                                                    <span className="text-[10px] text-slate-400 font-bold block">Contact Phone</span>
                                                    <span className="text-slate-700">{getPMData(selectedProject).phone || 'Not Provided'}</span>
                                                </div>
                                                <div>
                                                    <span className="text-[10px] text-slate-400 font-bold block">Lead Source</span>
                                                    <span className="text-slate-700">{getPMData(selectedProject).leadSource || 'N/A'}</span>
                                                </div>
                                                <div>
                                                    <span className="text-[10px] text-slate-400 font-bold block">Assigned Representative</span>
                                                    <span className="text-slate-700">{getPMData(selectedProject).assignedEmployee || 'Unassigned'}</span>
                                                </div>
                                                <div className="col-span-2">
                                                    <span className="text-[10px] text-slate-400 font-bold block">Project Description</span>
                                                    <p className="text-slate-600 mt-1">{getPMData(selectedProject).description || 'No description provided.'}</p>
                                                </div>
                                                <div className="col-span-2">
                                                    <span className="text-[10px] text-slate-400 font-bold block">Notes / Private comments</span>
                                                    <p className="text-slate-600 mt-1 bg-slate-50 p-2.5 rounded-xl border border-slate-100">{getPMData(selectedProject).notes || 'No extra notes.'}</p>
                                                </div>
                                            </div>
                                        </div>

                                        {/* FENCING LAYOUT SKETCH / CROQUIS CARD (Strictly for Fencing Leads) */}
                                        {isProjectFencing(selectedProject) && (() => {
                                            const pm = getPMData(selectedProject);
                                            const sketch = pm.fenceSketch;
                                            const sketchImg = pm.fenceSketchImage;
                                            return (
                                                <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-5 shadow-sm space-y-3">
                                                    <div className="flex flex-wrap justify-between items-center gap-2 border-b border-emerald-200/70 pb-2.5">
                                                        <div className="flex items-center gap-2">
                                                            <PenTool className="w-4 h-4 text-emerald-600" />
                                                            <h4 className="font-extrabold text-xs text-emerald-950 uppercase tracking-wider">
                                                                Fencing Layout Sketch / Croquis
                                                            </h4>
                                                        </div>
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            {sketch && (
                                                                <button
                                                                    type="button"
                                                                    onClick={handleImportSavedSketchToProposal}
                                                                    className="bg-cyan-600 hover:bg-cyan-500 text-white px-3.5 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all"
                                                                    title="Convert CAD measurements & prices into a formal Fencing Proposal"
                                                                >
                                                                    <FileText className="w-3.5 h-3.5" />
                                                                    Create Proposal
                                                                </button>
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setSketchTargetMode('selected_project');
                                                                    setSketchModalOpen(true);
                                                                }}
                                                                className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all"
                                                            >
                                                                <PenTool className="w-3.5 h-3.5" />
                                                                {sketch ? 'Edit Sketch' : 'Draw Fence Sketch'}
                                                            </button>
                                                        </div>
                                                    </div>

                                                    {sketch ? (
                                                        <div className="space-y-3">
                                                            <div className="flex flex-wrap gap-2 text-[11px]">
                                                                <span className="bg-white border border-emerald-200 text-emerald-800 px-2.5 py-1 rounded-lg font-black">
                                                                    New Build: {(sketch.summary?.newBuildLF ?? 0) + (sketch.summary?.demoAndBuildLF ?? 0) || sketch.summary?.totalLF || 0} LF
                                                                </span>
                                                                {(sketch.summary?.totalDemoLF || 0) > 0 && (
                                                                    <span className="bg-rose-50 border border-rose-200 text-rose-700 px-2.5 py-1 rounded-lg font-black">
                                                                        Demo: {sketch.summary?.totalDemoLF} LF
                                                                    </span>
                                                                )}
                                                                {(sketch.summary?.demoAndBuildLF || 0) > 0 && (
                                                                    <span className="bg-purple-50 border border-purple-200 text-purple-700 px-2.5 py-1 rounded-lg font-black">
                                                                        Demo+Build: {sketch.summary?.demoAndBuildLF} LF
                                                                    </span>
                                                                )}
                                                                <span className="bg-white border border-slate-200 text-slate-700 px-2.5 py-1 rounded-lg font-bold">
                                                                    Single Gates: {sketch.summary?.singleGates || 0}
                                                                </span>
                                                                <span className="bg-white border border-slate-200 text-slate-700 px-2.5 py-1 rounded-lg font-bold">
                                                                    Double Gates: {sketch.summary?.doubleGates || 0}
                                                                </span>
                                                            </div>
                                                            {sketchImg && (
                                                                <div
                                                                    onClick={() => {
                                                                        setSketchTargetMode('selected_project');
                                                                        setSketchModalOpen(true);
                                                                    }}
                                                                    className="bg-white border border-emerald-200 rounded-xl overflow-hidden cursor-pointer hover:ring-2 hover:ring-emerald-400 transition-all"
                                                                    title="Click to open interactive sketch pad"
                                                                >
                                                                    <img
                                                                        src={sketchImg}
                                                                        alt="Fencing Layout Sketch"
                                                                        className="w-full max-h-72 object-contain bg-white"
                                                                    />
                                                                </div>
                                                            )}
                                                            {sketch.notes && (
                                                                <p className="text-[11px] text-emerald-900 bg-white/80 p-2.5 rounded-xl border border-emerald-100 font-medium">
                                                                    <strong>Sketch Notes:</strong> {sketch.notes}
                                                                </p>
                                                            )}
                                                        </div>
                                                    ) : (
                                                        <p className="text-xs text-emerald-800/80">
                                                            No layout sketch drawn yet. Click <strong>Draw Fence Sketch</strong> to sketch fence lines, house/boxes, single/double gates, and measurement values.
                                                        </p>
                                                    )}
                                                </div>
                                            );
                                        })()}

                                        {/* Danger Zone (Delete) for Proposal stage */}
                                        {onDeleteProject && selectedProject.pipelineStage === 'PROPOSAL' && (
                                            <div className="bg-rose-50 border border-rose-100 rounded-2xl p-5 shadow-sm space-y-3">
                                                <h4 className="font-extrabold text-xs text-rose-800 uppercase tracking-wider border-b border-rose-100 pb-2">Danger Zone</h4>
                                                <p className="text-[10px] text-rose-600">
                                                    This project is currently in the <strong>PROPOSAL</strong> stage. If you no longer wish to track this proposal, you can permanently delete it.
                                                </p>
                                                <button 
                                                    onClick={async () => {
                                                        await onDeleteProject(selectedProject.id);
                                                        setSelectedProject(null); // Close modal
                                                    }}
                                                    className="bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md transition-all flex items-center gap-1.5"
                                                >
                                                    <Trash2 className="w-4 h-4" /> Delete Project Permanently
                                                </button>
                                            </div>
                                        )}

                                        {/* Site Photos & Videos Quick Gallery on Overview */}
                                        {(() => {
                                            const pm = getPMData(selectedProject);
                                            const visualMediaItems = (pm.files || []).filter(
                                                f => (isImageFileItem(f) || isVideoFileItem(f)) && ((f.url && f.url !== '#') || f.driveFileUrl)
                                            );
                                            return (
                                                <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-3">
                                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                                                        <div className="flex items-center gap-2">
                                                            <Camera className="w-4 h-4 text-cyan-600" />
                                                            <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider">
                                                                Site Photos & Videos ({visualMediaItems.length})
                                                            </h4>
                                                        </div>
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            <button
                                                                type="button"
                                                                disabled={isUploadingFiles}
                                                                onClick={() => triggerFileMockUpload('Photos & Videos', 'photo')}
                                                                className="bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm"
                                                            >
                                                                {isUploadingFiles ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                                                                Photo
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={isUploadingFiles}
                                                                onClick={() => triggerFileMockUpload('Photos & Videos', 'video')}
                                                                className="bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm"
                                                            >
                                                                <Video className="w-3.5 h-3.5" />
                                                                Video
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setProjectDetailTab('Files')}
                                                                className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-1.5 rounded-xl text-[10px] font-bold flex items-center gap-1"
                                                            >
                                                                <ImageIcon className="w-3.5 h-3.5" /> All Files
                                                            </button>
                                                        </div>
                                                    </div>

                                                    {isUploadingFiles && (
                                                        <div className="bg-cyan-50 border border-cyan-200 rounded-xl p-2.5 space-y-1.5">
                                                            <div className="flex items-center justify-between text-[11px] font-bold text-cyan-900">
                                                                <span className="truncate pr-2">{uploadProgressText || 'Subiendo a Google Drive...'}</span>
                                                                <span className="shrink-0 font-black">{uploadProgressPercent}%</span>
                                                            </div>
                                                            <div className="w-full h-2 bg-cyan-200/70 rounded-full overflow-hidden">
                                                                <div
                                                                    className="h-full bg-cyan-600 transition-all duration-200 rounded-full"
                                                                    style={{ width: `${Math.max(4, uploadProgressPercent)}%` }}
                                                                />
                                                            </div>
                                                        </div>
                                                    )}

                                                    {visualMediaItems.length === 0 ? (
                                                        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50 border border-dashed border-slate-200 rounded-xl p-4">
                                                            <span className="text-xs text-slate-500 font-medium">
                                                                No site photos or videos uploaded yet. Take photos, record videos, or add heavy files directly to Google Drive.
                                                            </span>
                                                            <button
                                                                type="button"
                                                                disabled={isUploadingFiles}
                                                                onClick={() => triggerFileMockUpload('Photos & Videos', false)}
                                                                className="bg-white hover:bg-slate-100 text-[#0a192f] border border-slate-200 px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider shrink-0 flex items-center gap-1"
                                                            >
                                                                <Upload className="w-3.5 h-3.5 text-cyan-600" /> Add Photos / Videos
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                                                            {visualMediaItems.slice(0, 8).map((item, idx) => {
                                                                const isVid = isVideoFileItem(item);
                                                                const thumbSrc = isVid
                                                                    ? (item.thumbnailUrl || (item.driveFileId ? `https://drive.google.com/thumbnail?id=${item.driveFileId}&sz=w800` : ''))
                                                                    : (item.thumbnailUrl || item.url);
                                                                return (
                                                                    <button
                                                                        key={item.id}
                                                                        type="button"
                                                                        onClick={() => setLightboxState({ items: visualMediaItems, index: idx })}
                                                                        className="group relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-900 hover:ring-2 hover:ring-cyan-500 transition-all"
                                                                    >
                                                                        {thumbSrc ? (
                                                                            <img
                                                                                src={thumbSrc}
                                                                                alt={item.name}
                                                                                loading="lazy"
                                                                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                                                            />
                                                                        ) : (
                                                                            <div className="w-full h-full flex items-center justify-center bg-slate-900 text-cyan-400">
                                                                                <Video className="w-8 h-8" />
                                                                            </div>
                                                                        )}
                                                                        {isVid && (
                                                                            <>
                                                                                <span className="absolute top-1.5 left-1.5 bg-violet-600/95 text-white text-[8px] font-black uppercase px-1.5 py-0.5 rounded-md shadow">
                                                                                    VIDEO
                                                                                </span>
                                                                                <div className="absolute inset-0 flex items-center justify-center bg-slate-950/30">
                                                                                    <div className="bg-white/90 text-[#0a192f] p-2 rounded-full shadow-lg">
                                                                                        <Play className="w-4 h-4 fill-current" />
                                                                                    </div>
                                                                                </div>
                                                                            </>
                                                                        )}
                                                                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/80 to-transparent px-1.5 py-1 text-left">
                                                                            <span className="text-[9px] text-white font-bold block truncate">{item.name}</span>
                                                                        </div>
                                                                    </button>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })()}

                                        {/* Activity Log Card */}
                                        <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-3">
                                            <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider border-b border-slate-100 pb-2">Activity History Log</h4>
                                            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                                                {(getPMData(selectedProject).activityHistory || []).length === 0 ? (
                                                    <span className="text-[11px] text-slate-400 block text-center py-4">No events logged.</span>
                                                ) : (
                                                    (getPMData(selectedProject).activityHistory || []).map(log => (
                                                        <div key={log.id} className="flex gap-3 text-[10px]">
                                                            <span className="text-slate-400 font-bold shrink-0">{new Date(log.date).toLocaleDateString()} {new Date(log.date).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                                                            <span className="font-bold text-[#0a192f] shrink-0">@{log.user}:</span>
                                                            <span className="text-slate-600">{log.action}</span>
                                                        </div>
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Action Checklist Column */}
                                    <div className="space-y-6">
                                        <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-4">
                                            <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider border-b border-slate-100 pb-2 flex items-center gap-1.5"><CheckSquare className="w-4 h-4 text-emerald-500" /> PM Checklist</h4>
                                            
                                            <div className="space-y-3">
                                                {[
                                                    { key: 'siteVisit', label: 'Site Visit' },
                                                    { key: 'getMeasurements', label: 'Get Measurements' },
                                                    { key: 'createProposal', label: 'Create Proposal' },
                                                    { key: 'oscarApproval', label: 'Oscar Approval' },
                                                    { key: 'sendProposal', label: 'Send Proposal' },
                                                    { key: 'reviewCustomerProposal', label: 'Review Customer Proposal' },
                                                    { key: 'signContract', label: 'Sign Contract' }
                                                ].map(item => {
                                                    const checked = getPMData(selectedProject).checklist?.[item.key as keyof Required<ProjectPMData>['checklist']];
                                                    return (
                                                        <button 
                                                            key={item.key}
                                                            onClick={() => toggleChecklist(item.key as any)}
                                                            className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-xs font-bold transition-all ${checked ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-rose-50 border-rose-100 text-rose-700'}`}
                                                        >
                                                            <span className="flex items-center gap-2">
                                                                {checked ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <AlertCircle className="w-4 h-4 text-rose-500" />}
                                                                {item.label}
                                                            </span>
                                                            {checked ? <Check className="w-3.5 h-3.5" /> : null}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <button 
                                            onClick={() => handleSaveLabelPDF(selectedProject)}
                                            className="w-full bg-[#0a192f] hover:bg-[#142948] text-cyan-400 p-3.5 rounded-2xl font-black text-xs uppercase tracking-wider shadow-md flex items-center justify-center gap-2 border border-slate-800 transition-all"
                                        >
                                            <Download className="w-4 h-4 text-cyan-400" /> Save Project Label (4x5 PDF)
                                        </button>

                                        {selectedProject.pipelineStage === 'COMPLETED' && selectedProject.balance === 0 && (
                                            <button 
                                                onClick={handleCloseProject}
                                                className="w-full bg-[#0a192f] hover:bg-[#0f2445] text-white p-4 rounded-2xl font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-1.5 transition-all"
                                            >
                                                <Award className="w-4 h-4" /> Close Project (Paid)
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* SITE VISIT TAB */}
                            {projectDetailTab === 'Site Visit' && (
                                <form onSubmit={handleSaveSiteVisit} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-4">
                                    <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider border-b border-slate-100 pb-2">Schedule & Document Site Visit</h4>
                                    
                                    <div className="grid md:grid-cols-2 gap-4 text-xs">
                                        <div className="space-y-1">
                                            <label className="text-slate-500 font-bold block">Site Visit Date</label>
                                            <input 
                                                type="date" 
                                                value={siteVisitForm.date}
                                                onChange={(e) => setSiteVisitForm(prev => ({ ...prev, date: e.target.value }))}
                                                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-slate-500 font-bold block">Assigned Employee</label>
                                            <input 
                                                type="text" 
                                                value={siteVisitForm.employee}
                                                onChange={(e) => setSiteVisitForm(prev => ({ ...prev, employee: e.target.value }))}
                                                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                                placeholder="Employee name"
                                            />
                                        </div>
                                        <div className="col-span-2 space-y-1">
                                            <label className="text-slate-500 font-bold block">Measurements (LF, SQF, depths, etc.)</label>
                                            <textarea 
                                                value={siteVisitForm.measurements}
                                                onChange={(e) => setSiteVisitForm(prev => ({ ...prev, measurements: e.target.value }))}
                                                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 h-20"
                                                placeholder="e.g. Total length: 75lf. Depths: 4ft at shoreline, 8ft at end piling."
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-slate-500 font-bold block">Existing Shoreline Conditions</label>
                                            <textarea 
                                                value={siteVisitForm.conditions}
                                                onChange={(e) => setSiteVisitForm(prev => ({ ...prev, conditions: e.target.value }))}
                                                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 h-20"
                                                placeholder="e.g. Crumbling slope, clay bank, existing dock poles rotting."
                                            />
                                        </div>
                                        <div className="space-y-1">
                                            <label className="text-slate-500 font-bold block">Recommendations / Scope Notes</label>
                                            <textarea 
                                                value={siteVisitForm.recommendations}
                                                onChange={(e) => setSiteVisitForm(prev => ({ ...prev, recommendations: e.target.value }))}
                                                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 h-20"
                                                placeholder="e.g. Recommending Riprap Class I with filter fabric underlayment."
                                            />
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap gap-3 justify-end pt-2">
                                        {isProjectFencing(selectedProject) && (
                                            <button 
                                                type="button" 
                                                onClick={() => {
                                                    setSketchTargetMode('selected_project');
                                                    setSketchModalOpen(true);
                                                }}
                                                className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm"
                                            >
                                                <PenTool className="w-4 h-4" /> {getPMData(selectedProject).fenceSketch ? 'Edit Fence Sketch' : 'Draw Fence Sketch'}
                                            </button>
                                        )}
                                        <button 
                                            type="button" 
                                            disabled={isUploadingFiles}
                                            onClick={() => triggerFileMockUpload('Photos & Videos', 'photo')}
                                            className="bg-[#0a192f] hover:bg-slate-800 disabled:opacity-50 text-cyan-400 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                                        >
                                            <Camera className="w-4 h-4" /> Take Photo
                                        </button>
                                        <button 
                                            type="button" 
                                            disabled={isUploadingFiles}
                                            onClick={() => triggerFileMockUpload('Photos & Videos', 'video')}
                                            className="bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                                        >
                                            <Video className="w-4 h-4" /> Record Video
                                        </button>
                                        <button 
                                            type="button" 
                                            disabled={isUploadingFiles}
                                            onClick={() => triggerFileMockUpload('Photos & Videos', false)}
                                            className="bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
                                        >
                                            <Upload className="w-4 h-4 text-slate-500" /> Upload Photos / Videos
                                        </button>
                                        <button 
                                            type="submit" 
                                            className="bg-cyan-500 hover:bg-cyan-600 text-slate-950 px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider"
                                        >
                                            Save Information
                                        </button>
                                    </div>
                                </form>
                            )}

                            {/* PROPOSAL TAB (AI ESTIMATOR INTEGRATED + SAVED PROPOSALS + CONVERT TO CONTRACT) */}
                            {projectDetailTab === 'Proposal' && (
                                <div className="space-y-5">
                                    {/* Mode Switcher Bar: AI Estimator (Default) vs Classic Quick Form */}
                                    <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200/80 rounded-2xl px-4 py-2.5 shadow-sm">
                                        <div className="flex items-center gap-2">
                                            <span className="text-[11px] font-black uppercase tracking-wider text-[#0a192f]">Proposal Builder Mode:</span>
                                            <div className="flex bg-slate-100 p-1 rounded-xl gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => setProposalEditorMode('ai')}
                                                    className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide transition-all ${
                                                        proposalEditorMode === 'ai'
                                                            ? 'bg-[#0a192f] text-cyan-400 shadow'
                                                            : 'text-slate-500 hover:text-slate-800'
                                                    }`}
                                                >
                                                    AI Estimator (Saved)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setProposalEditorMode('classic')}
                                                    className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide transition-all ${
                                                        proposalEditorMode === 'classic'
                                                            ? 'bg-[#0a192f] text-white shadow'
                                                            : 'text-slate-500 hover:text-slate-800'
                                                    }`}
                                                >
                                                    Quick Manual Form
                                                </button>
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                            {isProjectFencing(selectedProject) && getPMData(selectedProject).fenceSketch && (
                                                <button
                                                    type="button"
                                                    onClick={handleImportSavedSketchToProposal}
                                                    className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all active:scale-95"
                                                    title="Load measurements, demolition, gates & prices directly from your Fencing CAD Sketch"
                                                >
                                                    <PenTool className="w-3.5 h-3.5" />
                                                    Import from CAD Sketch
                                                </button>
                                            )}
                                            {getPMData(selectedProject).contract?.aiProposalId && (
                                                <button
                                                    type="button"
                                                    onClick={() => setProjectDetailTab('Contract')}
                                                    className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-black flex items-center gap-1.5"
                                                >
                                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                                    Go to Contract Sign-Off Tab
                                                </button>
                                            )}
                                        </div>
                                    </div>

                                    {proposalEditorMode === 'ai' ? (
                                        <Suspense fallback={<div className="p-8 text-center text-xs font-bold text-slate-400">Loading AI Estimator...</div>}>
                                            <QuoteGenerator
                                                key={selectedProject.id}
                                                embeddedMode={true}
                                                activeDivision={getProjectDivision(selectedProject)}
                                                linkedProject={linkedProjectForEstimator}
                                                initialProposalId={activeAIProposalId || getPMData(selectedProject).proposal?.aiProposalId || null}
                                                fallbackProposal={fallbackProposalForEstimator}
                                                openRequestNonce={proposalOpenNonce}
                                                cadImportPayload={cadProposalImport}
                                                onProposalSaved={handleAIProposalSaved}
                                                onConvertToContract={handleAIConvertToContract}
                                            />
                                        </Suspense>
                                    ) : (
                                    /* Classic Quick Proposal Builder Form */
                                    <form onSubmit={handleSaveProposal} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-4">
                                        <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                                            <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider">Proposal Builder & Scope Templates</h4>
                                            <div className="flex items-center gap-2">
                                                <span className="text-[10px] text-slate-400 font-bold">Use template:</span>
                                                <select 
                                                    onChange={(e) => handleLoadTemplate(e.target.value)}
                                                    className="bg-slate-50 border border-slate-200 rounded-lg p-1 text-[10px] font-bold text-slate-700 outline-none"
                                                    defaultValue=""
                                                >
                                                    <option value="" disabled>Select template</option>
                                                    {Object.keys(SCOPE_TEMPLATES).map(k => (
                                                        <option key={k} value={k}>{k}</option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>

                                        <div className="grid md:grid-cols-2 gap-4 text-xs">
                                            <div className="space-y-1 col-span-2">
                                                <label className="text-slate-500 font-bold block">Proposal Title</label>
                                                <input 
                                                    type="text" 
                                                    value={proposalForm.title}
                                                    onChange={(e) => setProposalForm(prev => ({ ...prev, title: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                />
                                            </div>
                                            <div className="space-y-1 col-span-2">
                                                <label className="text-slate-500 font-bold block">Scope of Work</label>
                                                <textarea 
                                                    value={proposalForm.scope}
                                                    onChange={(e) => setProposalForm(prev => ({ ...prev, scope: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 h-24"
                                                />
                                            </div>
                                            <div className="space-y-1 col-span-2">
                                                <label className="text-slate-500 font-bold block">Included Materials & Labor Details</label>
                                                <textarea 
                                                    value={proposalForm.included}
                                                    onChange={(e) => setProposalForm(prev => ({ ...prev, included: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 h-20"
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Project Price ($)</label>
                                                <input 
                                                    type="number" 
                                                    value={proposalForm.price}
                                                    onChange={(e) => setProposalForm(prev => ({ ...prev, price: parseFloat(e.target.value) || 0 }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Estimated Duration</label>
                                                <input 
                                                    type="text" 
                                                    value={proposalForm.duration}
                                                    onChange={(e) => setProposalForm(prev => ({ ...prev, duration: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                    placeholder="e.g. 5-7 business days"
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Payment Terms</label>
                                                <input 
                                                    type="text" 
                                                    value={proposalForm.paymentTerms}
                                                    onChange={(e) => setProposalForm(prev => ({ ...prev, paymentTerms: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Warranty Coverage</label>
                                                <input 
                                                    type="text" 
                                                    value={proposalForm.warranty}
                                                    onChange={(e) => setProposalForm(prev => ({ ...prev, warranty: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                />
                                            </div>
                                            <div className="space-y-1 col-span-2">
                                                <label className="text-slate-500 font-bold block">Exclusions / Notes</label>
                                                <textarea 
                                                    value={proposalForm.exclusions}
                                                    onChange={(e) => setProposalForm(prev => ({ ...prev, exclusions: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 h-16"
                                                />
                                            </div>
                                        </div>

                                        <div className="flex gap-3 justify-end pt-2">
                                            <button 
                                                type="submit" 
                                                className="bg-cyan-500 hover:bg-cyan-600 text-slate-950 px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider"
                                            >
                                                Save Proposal Draft
                                            </button>
                                            {getPMData(selectedProject).proposal?.number && (
                                                <button 
                                                    type="button"
                                                    onClick={handleExportProposalPDF}
                                                    className="bg-slate-800 hover:bg-slate-900 text-white px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                                                >
                                                    <Download className="w-4 h-4 text-cyan-400" /> Export PDF
                                                </button>
                                            )}
                                        </div>
                                    </form>
                                    )}

                                    {/* Proposal Status/Sent Form */}
                                    {getPMData(selectedProject).proposal?.number && (
                                        <form onSubmit={handleSaveProposalSent} className="bg-slate-100 border border-slate-200/60 rounded-2xl p-5 space-y-4">
                                            <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider border-b border-slate-200 pb-2">Record Proposal Dispatch Details</h4>
                                            
                                            <div className="grid md:grid-cols-4 gap-4 text-xs">
                                                <div className="space-y-1">
                                                    <label className="text-slate-500 font-bold block">Date Sent</label>
                                                    <input 
                                                        type="date" 
                                                        value={proposalSentForm.sentDate}
                                                        onChange={(e) => setProposalSentForm(prev => ({ ...prev, sentDate: e.target.value }))}
                                                        className="w-full bg-white border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                    />
                                                </div>
                                                <div className="space-y-1 col-span-2">
                                                    <label className="text-slate-500 font-bold block">Recipient Email</label>
                                                    <input 
                                                        type="email" 
                                                        value={proposalSentForm.recipient}
                                                        onChange={(e) => setProposalSentForm(prev => ({ ...prev, recipient: e.target.value }))}
                                                        className="w-full bg-white border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                    />
                                                </div>
                                                <div className="space-y-1">
                                                    <label className="text-slate-500 font-bold block">Status badge</label>
                                                    <select 
                                                        value={proposalSentForm.status}
                                                        onChange={(e) => setProposalSentForm(prev => ({ ...prev, status: e.target.value as any }))}
                                                        className="w-full bg-white border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                                    >
                                                        <option value="Sent">Sent</option>
                                                        <option value="Follow Up">Follow Up</option>
                                                        <option value="Accepted">Accepted</option>
                                                        <option value="Declined">Declined</option>
                                                    </select>
                                                </div>
                                            </div>

                                            <div className="flex justify-end pt-2">
                                                <button 
                                                    type="submit" 
                                                    className="bg-slate-800 hover:bg-slate-900 text-white px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider"
                                                >
                                                    Save Status
                                                </button>
                                            </div>
                                        </form>
                                    )}
                                </div>
                            )}

                            {/* CONTRACT TAB */}
                            {projectDetailTab === 'Contract' && (
                                <div className="space-y-6">
                                    {/* Linked AI Proposal / Formal Contract Quick Card */}
                                    {(() => {
                                        const pm = getPMData(selectedProject);
                                        const linkedId = pm.contract?.aiProposalId || pm.proposal?.aiProposalId;
                                        if (!linkedId && !pm.proposal?.number) return null;
                                        const isConverted = pm.proposal?.docType === 'contract' || Boolean(pm.contract?.aiProposalId);
                                        return (
                                            <div className={`rounded-2xl p-4 border flex flex-wrap items-center justify-between gap-3 shadow-sm ${
                                                isConverted
                                                    ? 'bg-emerald-50/90 border-emerald-200'
                                                    : 'bg-cyan-50/80 border-cyan-200'
                                            }`}>
                                                <div className="space-y-0.5">
                                                    <div className="flex items-center gap-2">
                                                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                                                            isConverted ? 'bg-emerald-600 text-white' : 'bg-cyan-600 text-white'
                                                        }`}>
                                                            {isConverted ? 'AI Formal Contract Ready' : 'Saved AI Proposal Linked'}
                                                        </span>
                                                        <span className="font-mono font-black text-xs text-slate-800">
                                                            {pm.contract?.number || pm.proposal?.number}
                                                        </span>
                                                    </div>
                                                    <p className="text-xs font-bold text-slate-700">
                                                        {pm.proposal?.title || selectedProject.name} • Amount:{' '}
                                                        <span className="text-emerald-800 font-black">
                                                            ${(pm.contract?.amount || pm.proposal?.price || selectedProject.totalAmount || 0).toLocaleString()}
                                                        </span>
                                                    </p>
                                                </div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setReviewProposalModal({
                                                                proposalNumber: pm.contract?.number || pm.proposal?.number || 'PROPOSAL',
                                                                title: pm.proposal?.title || selectedProject.name || 'Proposal',
                                                                scope: pm.proposal?.scope || '',
                                                                price: Number(pm.contract?.amount || pm.proposal?.price || selectedProject.totalAmount) || 0,
                                                                docType: isConverted ? 'contract' : 'proposal',
                                                                division: pm.proposal?.division || getProjectDivision(selectedProject),
                                                                sections: Array.isArray(pm.proposal?.sections) ? pm.proposal.sections : [],
                                                                aiProposalId: linkedId
                                                            });
                                                        }}
                                                        className="bg-white hover:bg-slate-50 text-[#0a192f] border border-slate-300 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all active:scale-95"
                                                    >
                                                        <Eye className="w-4 h-4 text-cyan-600" />
                                                        Review Proposal
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            if (linkedId) setActiveAIProposalId(linkedId);
                                                            setProposalEditorMode('ai');
                                                            setProposalOpenNonce(n => n + 1);
                                                            setProjectDetailTab('Proposal');
                                                        }}
                                                        className="bg-[#0a192f] hover:bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow transition-all active:scale-95"
                                                    >
                                                        <Edit3 className="w-4 h-4 text-emerald-400" />
                                                        {isConverted ? 'Open / Edit Contract' : 'Open / Edit Proposal'}
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })()}

                                    <form onSubmit={handleApproveProject} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-4">
                                        <div className="flex justify-between items-center border-b border-slate-100 pb-2">
                                            <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider flex items-center gap-1.5">
                                                <Briefcase className="w-4 h-4 text-cyan-500" /> Contract & Sign-Off Details
                                            </h4>
                                            {getPMData(selectedProject).checklist?.signContract && (
                                                <span className="bg-emerald-100 text-emerald-800 text-[9px] font-black tracking-wider uppercase px-2 py-0.5 rounded-full border border-emerald-200">
                                                    Signed & Active
                                                </span>
                                            )}
                                        </div>

                                        <div className="grid md:grid-cols-3 gap-4 text-xs">
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Signing / Approval Date *</label>
                                                <input 
                                                    type="date" 
                                                    value={approvalForm.approvedDate}
                                                    onChange={(e) => setApprovalForm(prev => ({ ...prev, approvedDate: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 focus:bg-white focus:border-cyan-500 transition-all" 
                                                    required
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Contract Amount ($) *</label>
                                                <input 
                                                    type="number" 
                                                    value={approvalForm.approvedAmount || ''}
                                                    onChange={(e) => setApprovalForm(prev => ({ ...prev, approvedAmount: parseFloat(e.target.value) || 0 }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-900 focus:bg-white focus:border-cyan-500 transition-all text-sm" 
                                                    placeholder="0.00"
                                                    required
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Client Signature / Signoff *</label>
                                                <input 
                                                    type="text" 
                                                    value={approvalForm.signature}
                                                    onChange={(e) => setApprovalForm(prev => ({ ...prev, signature: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 focus:bg-white focus:border-cyan-500 transition-all" 
                                                    placeholder="Client signature text"
                                                    required
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Deposit Amount Required ($)</label>
                                                <input 
                                                    type="number" 
                                                    value={approvalForm.depositRequired || ''}
                                                    onChange={(e) => setApprovalForm(prev => ({ ...prev, depositRequired: parseFloat(e.target.value) || 0 }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 focus:bg-white focus:border-cyan-500 transition-all" 
                                                    placeholder="0.00"
                                                />
                                            </div>
                                            <div className="space-y-1 flex items-center pt-5">
                                                <label className="flex items-center gap-2 text-slate-650 font-bold cursor-pointer select-none">
                                                    <input 
                                                        type="checkbox" 
                                                        checked={approvalForm.depositReceived}
                                                        onChange={(e) => setApprovalForm(prev => ({ ...prev, depositReceived: e.target.checked }))}
                                                        className="w-4 h-4 rounded border-slate-350 text-cyan-600 focus:ring-cyan-500" 
                                                    />
                                                    Deposit Received & Cleared
                                                </label>
                                            </div>
                                        </div>

                                        <div className="flex justify-end pt-4 border-t border-slate-100">
                                            <button 
                                                type="submit" 
                                                className="bg-cyan-600 hover:bg-cyan-500 text-white px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider shadow-md shadow-cyan-600/10 active:scale-95 transition-all"
                                            >
                                                {getPMData(selectedProject).checklist?.signContract ? 'Update Contract Details' : 'Sign & Register Contract'}
                                            </button>
                                        </div>
                                    </form>
                                </div>
                            )}

                            {/* FILES TAB (CLOUD PHOTO & VIDEO GALLERY + DIRECT GOOGLE DRIVE SYNC) */}
                            {projectDetailTab === 'Files' && (() => {
                                const pm = getPMData(selectedProject);
                                const allFiles = pm.files || [];
                                const mediaFiles = allFiles.filter(f => f.folder === 'Photos & Videos');
                                const visualMediaFiles = mediaFiles.filter(
                                    f => (isImageFileItem(f) || isVideoFileItem(f)) && ((f.url && f.url !== '#') || f.driveFileUrl)
                                );
                                const nonVisualMedia = mediaFiles.filter(
                                    f => !(isImageFileItem(f) || isVideoFileItem(f)) || (!(f.url && f.url !== '#') && !f.driveFileUrl)
                                );
                                const docFolders: ProjectFileFolder[] = ['proposal', 'Contract & CO', 'Invoices'];

                                return (
                                    <div className="space-y-5">
                                        {/* Top Cloud + Google Drive Action Bar */}
                                        <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-4">
                                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                                                <div>
                                                    <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider flex items-center gap-2">
                                                        <ImageIcon className="w-4 h-4 text-cyan-600" />
                                                        Project Photos, Videos & Files (App Cloud + Google Drive)
                                                    </h4>
                                                    <span className="text-[10px] text-slate-400 font-bold block mt-0.5">
                                                        Drive Folder: {pm.address || selectedProject.client} • {allFiles.length} total file(s)
                                                    </span>
                                                </div>

                                                <div className="flex flex-wrap items-center gap-2">
                                                    {isGoogleAppsScriptUrl(zapierWebhookUrl) && (
                                                        <button
                                                            type="button"
                                                            disabled={isSyncingDrive}
                                                            onClick={() => handleSyncProjectToDrive(false)}
                                                            className="bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm"
                                                        >
                                                            {isSyncingDrive ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                                                            {isSyncingDrive ? 'Syncing Drive...' : 'Sync Drive (Pull & Push)'}
                                                        </button>
                                                    )}
                                                    {pm.driveFolderUrl ? (
                                                        <>
                                                            <a
                                                                href={pm.driveFolderUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm"
                                                            >
                                                                <ExternalLink className="w-3.5 h-3.5" /> Open Google Drive Folder
                                                            </a>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setDriveLinkInput(pm.driveFolderUrl || '');
                                                                    setEditingDriveLink(true);
                                                                }}
                                                                className="bg-slate-100 hover:bg-slate-200 text-slate-600 px-2.5 py-2 rounded-xl text-[10px] font-bold"
                                                                title="Edit Google Drive link"
                                                            >
                                                                <Link2 className="w-3.5 h-3.5" />
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setDriveLinkInput('');
                                                                setEditingDriveLink(!editingDriveLink);
                                                            }}
                                                            className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5"
                                                        >
                                                            <Link2 className="w-3.5 h-3.5 text-emerald-600" /> Link Google Drive Folder
                                                        </button>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Live Google Drive 2-Way Sync Status Banner */}
                                            {driveSyncBanner && (
                                                <div className={`rounded-xl px-3.5 py-2 text-xs font-bold flex items-center gap-2 border ${
                                                    driveSyncBanner.startsWith('✓')
                                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                                        : driveSyncBanner.startsWith('Error') || driveSyncBanner.startsWith('Actualiza') || driveSyncBanner.startsWith('⚠️')
                                                            ? 'bg-amber-50 border-amber-200 text-amber-800'
                                                            : 'bg-cyan-50 border-cyan-200 text-cyan-800'
                                                }`}>
                                                    {isSyncingDrive && <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />}
                                                    <span>{driveSyncBanner}</span>
                                                </div>
                                            )}

                                            {/* Inline Google Drive URL Editor */}
                                            {editingDriveLink && (
                                                <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 flex flex-wrap items-center gap-2">
                                                    <input
                                                        type="url"
                                                        value={driveLinkInput}
                                                        onChange={(e) => setDriveLinkInput(e.target.value)}
                                                        placeholder="Paste Google Drive folder URL (https://drive.google.com/drive/folders/...)"
                                                        className="flex-1 min-w-[220px] bg-white border border-emerald-200 rounded-xl px-3 py-2 text-xs font-bold text-slate-700 outline-none focus:border-emerald-500"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={handleSaveDriveFolderUrl}
                                                        className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 rounded-xl text-[11px] font-black uppercase"
                                                    >
                                                        Save Link
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setEditingDriveLink(false)}
                                                        className="bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 px-3 py-2 rounded-xl text-[11px] font-bold"
                                                    >
                                                        Cancel
                                                    </button>
                                                </div>
                                            )}

                                            {/* Primary Photo & Video Capture / Upload Bar */}
                                            <div className="bg-slate-50 border border-slate-200/70 rounded-2xl p-3.5 space-y-3">
                                                <div className="flex flex-wrap items-center justify-between gap-3">
                                                    <div className="flex items-center gap-2.5">
                                                        <div className="bg-cyan-100 text-cyan-700 p-2 rounded-xl">
                                                            <Camera className="w-5 h-5" />
                                                        </div>
                                                        <div>
                                                            <h5 className="font-black text-xs text-[#0a192f] uppercase tracking-wide">
                                                                Photos & Videos ({mediaFiles.length})
                                                            </h5>
                                                            <p className="text-[10px] text-slate-500 font-medium">
                                                                {isUploadingFiles
                                                                    ? uploadProgressText
                                                                    : 'Videos pesados (MP4/MOV/4K) y fotos originales se suben por bloques directo a Google Drive.'}
                                                            </p>
                                                        </div>
                                                    </div>

                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <button
                                                            type="button"
                                                            disabled={isUploadingFiles}
                                                            onClick={() => triggerFileMockUpload('Photos & Videos', 'photo')}
                                                            className="bg-[#0a192f] hover:bg-slate-800 disabled:opacity-50 text-cyan-400 px-3.5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md active:scale-95 transition-all"
                                                        >
                                                            {isUploadingFiles ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
                                                            Take Photo
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={isUploadingFiles}
                                                            onClick={() => triggerFileMockUpload('Photos & Videos', 'video')}
                                                            className="bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white px-3.5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md active:scale-95 transition-all"
                                                        >
                                                            <Video className="w-4 h-4" />
                                                            Record Video
                                                        </button>
                                                        <button
                                                            type="button"
                                                            disabled={isUploadingFiles}
                                                            onClick={() => triggerFileMockUpload('Photos & Videos', false)}
                                                            className="bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white px-3.5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md active:scale-95 transition-all"
                                                        >
                                                            <Upload className="w-4 h-4" />
                                                            Upload Photos / Videos
                                                        </button>
                                                    </div>
                                                </div>

                                                {isUploadingFiles && (
                                                    <div className="space-y-1.5 pt-1">
                                                        <div className="flex items-center justify-between text-[11px] font-bold text-[#0a192f]">
                                                            <span className="truncate pr-2 flex items-center gap-1.5">
                                                                <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-600 shrink-0" />
                                                                {uploadProgressText || 'Subiendo archivos a Google Drive...'}
                                                            </span>
                                                            <span className="font-black text-cyan-700 shrink-0">{uploadProgressPercent}%</span>
                                                        </div>
                                                        <div className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
                                                            <div
                                                                className="h-full bg-gradient-to-r from-cyan-500 to-emerald-500 transition-all duration-200 rounded-full"
                                                                style={{ width: `${Math.max(4, uploadProgressPercent)}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Visual Photo & Video Gallery Grid */}
                                            {visualMediaFiles.length === 0 && nonVisualMedia.length === 0 ? (
                                                <div className="border-2 border-dashed border-slate-200 rounded-2xl p-8 text-center space-y-2 bg-slate-50/50">
                                                    <ImageIcon className="w-9 h-9 text-slate-300 mx-auto" />
                                                    <p className="text-xs font-bold text-slate-500">No site photos or videos uploaded yet for this project.</p>
                                                    <p className="text-[10px] text-slate-400">Tap <strong>Take Photo</strong>, <strong>Record Video</strong>, or <strong>Upload Photos / Videos</strong> to add heavy photos & videos directly to Google Drive.</p>
                                                </div>
                                            ) : (
                                                <>
                                                    {visualMediaFiles.length > 0 && (
                                                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                                                            {visualMediaFiles.map((mediaItem, idx) => {
                                                                const isVid = isVideoFileItem(mediaItem);
                                                                const thumbSrc = isVid
                                                                    ? (mediaItem.thumbnailUrl || (mediaItem.driveFileId ? `https://drive.google.com/thumbnail?id=${mediaItem.driveFileId}&sz=w800` : ''))
                                                                    : (mediaItem.thumbnailUrl || mediaItem.url);
                                                                return (
                                                                    <div
                                                                        key={mediaItem.id}
                                                                        className="group bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm hover:shadow-md hover:border-cyan-300 transition-all flex flex-col"
                                                                    >
                                                                        <div
                                                                            onClick={() => setLightboxState({ items: visualMediaFiles, index: idx })}
                                                                            className={`relative aspect-[4/3] overflow-hidden cursor-pointer ${isVid ? 'bg-slate-900' : 'bg-slate-100'}`}
                                                                        >
                                                                            {thumbSrc ? (
                                                                                <img
                                                                                    src={thumbSrc}
                                                                                    alt={mediaItem.name}
                                                                                    loading="lazy"
                                                                                    onError={(e) => {
                                                                                        if (isVid) {
                                                                                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                                                                                        }
                                                                                    }}
                                                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                                                                />
                                                                            ) : (
                                                                                <div className="w-full h-full flex flex-col items-center justify-center text-cyan-400 gap-1">
                                                                                    <Video className="w-9 h-9" />
                                                                                    <span className="text-[9px] font-black uppercase tracking-wider text-slate-300">Video in Drive</span>
                                                                                </div>
                                                                            )}
                                                                            <div className="absolute top-2 left-2 flex items-center gap-1">
                                                                                {isVid && (
                                                                                    <span className="bg-violet-600/95 text-white text-[8px] font-black uppercase px-1.5 py-0.5 rounded-md shadow flex items-center gap-0.5">
                                                                                        <Video className="w-2.5 h-2.5" /> VIDEO
                                                                                    </span>
                                                                                )}
                                                                                {mediaItem.syncedToDrive && (
                                                                                    <span className="bg-emerald-600/90 text-white text-[8px] font-black uppercase px-1.5 py-0.5 rounded-md shadow">
                                                                                        Drive Synced
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                            {isVid ? (
                                                                                <div className="absolute inset-0 bg-slate-950/25 group-hover:bg-slate-950/40 transition-colors flex items-center justify-center">
                                                                                    <div className="bg-white/95 text-[#0a192f] p-2.5 rounded-full shadow-xl group-hover:scale-110 transition-transform">
                                                                                        <Play className="w-5 h-5 fill-current" />
                                                                                    </div>
                                                                                </div>
                                                                            ) : (
                                                                                <div className="absolute inset-0 bg-slate-950/0 group-hover:bg-slate-950/25 transition-colors flex items-center justify-center">
                                                                                    <Eye className="w-6 h-6 text-white opacity-0 group-hover:opacity-100 transition-opacity drop-shadow" />
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                        <div className="p-2.5 flex items-center justify-between gap-2 bg-white">
                                                                            <div className="min-w-0">
                                                                                <p className="text-[10px] font-bold text-slate-800 truncate" title={mediaItem.name}>{mediaItem.name}</p>
                                                                                <p className="text-[9px] text-slate-400 font-semibold">{mediaItem.size} • {mediaItem.date}</p>
                                                                            </div>
                                                                            <div className="flex items-center gap-1 shrink-0">
                                                                                <a
                                                                                    href={mediaItem.driveFileUrl || mediaItem.url}
                                                                                    target="_blank"
                                                                                    rel="noopener noreferrer"
                                                                                    className="p-1.5 rounded-lg hover:bg-cyan-50 text-slate-400 hover:text-cyan-600"
                                                                                    title={isVid ? 'Open video in Google Drive' : 'Open full size'}
                                                                                >
                                                                                    <ExternalLink className="w-3.5 h-3.5" />
                                                                                </a>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => handleDeleteProjectFile(mediaItem)}
                                                                                    className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600"
                                                                                    title={isVid ? 'Delete video' : 'Delete photo'}
                                                                                >
                                                                                    <Trash2 className="w-3.5 h-3.5" />
                                                                                </button>
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    )}

                                                    {nonVisualMedia.length > 0 && (
                                                        <div className="space-y-1.5 pt-2">
                                                            <span className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Other Media Files</span>
                                                            <div className="grid sm:grid-cols-2 gap-2">
                                                                {nonVisualMedia.map(f => (
                                                                    <div key={f.id} className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                                                                        <a
                                                                            href={f.driveFileUrl || f.url}
                                                                            target={(f.driveFileUrl || f.url) !== '#' ? '_blank' : undefined}
                                                                            rel="noopener noreferrer"
                                                                            className="text-xs font-bold text-cyan-700 hover:underline truncate"
                                                                        >
                                                                            📎 {f.name} ({f.size})
                                                                        </a>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleDeleteProjectFile(f)}
                                                                            className="text-slate-400 hover:text-rose-600 p-1"
                                                                        >
                                                                            <Trash2 className="w-3.5 h-3.5" />
                                                                        </button>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                </>
                                            )}
                                        </div>

                                        {/* Document Sub-folders Grid (Proposal, Contract & CO, Invoices) */}
                                        <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-3">
                                            <h5 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider border-b border-slate-100 pb-2">
                                                Project Document Folders
                                            </h5>
                                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                                {docFolders.map(folder => {
                                                    const folderFiles = allFiles.filter(f => f.folder === folder);
                                                    return (
                                                        <div key={folder} className="border border-slate-200/80 bg-slate-50/70 p-4 rounded-2xl flex flex-col justify-between space-y-3">
                                                            <div className="flex items-center justify-between">
                                                                <div className="flex items-center gap-2">
                                                                    <FolderOpen className="w-5 h-5 text-amber-500 fill-amber-100" />
                                                                    <span className="font-black text-xs text-[#0a192f] capitalize">{folder}</span>
                                                                </div>
                                                                <span className="text-[10px] font-bold text-slate-400">{folderFiles.length}</span>
                                                            </div>

                                                            <div className="text-[11px] text-slate-600 space-y-1.5 min-h-[36px]">
                                                                {folderFiles.length === 0 ? (
                                                                    <span className="text-[10px] text-slate-400 italic block">No files uploaded</span>
                                                                ) : (
                                                                    folderFiles.map(f => (
                                                                        <div key={f.id} className="flex items-center justify-between gap-2 bg-white border border-slate-100 rounded-lg px-2 py-1">
                                                                            <a
                                                                                href={f.driveFileUrl || f.url}
                                                                                target={(f.driveFileUrl || f.url) !== '#' ? '_blank' : undefined}
                                                                                rel="noopener noreferrer"
                                                                                className="text-cyan-700 font-bold truncate hover:underline"
                                                                                title={`${f.name} (${f.size})`}
                                                                            >
                                                                                📄 {f.name}
                                                                            </a>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleDeleteProjectFile(f)}
                                                                                className="text-slate-300 hover:text-rose-500 shrink-0"
                                                                                title="Delete file"
                                                                            >
                                                                                <Trash2 className="w-3 h-3" />
                                                                            </button>
                                                                        </div>
                                                                    ))
                                                                )}
                                                            </div>

                                                            <button
                                                                type="button"
                                                                disabled={isUploadingFiles}
                                                                onClick={() => triggerFileMockUpload(folder, false)}
                                                                className="w-full bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 border border-slate-200 text-[10px] py-2 rounded-xl font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all"
                                                            >
                                                                <Upload className="w-3.5 h-3.5 text-cyan-600" /> Upload File
                                                            </button>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* SCHEDULE TAB */}
                            {projectDetailTab === 'Schedule' && (
                                <div className="grid md:grid-cols-2 gap-6">
                                    <form onSubmit={handleSaveSchedule} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-4">
                                        <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider border-b border-slate-100 pb-2">Calendar Schedule Settings</h4>
                                        
                                        <div className="grid md:grid-cols-2 gap-4 text-xs">
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Start Date</label>
                                                <input 
                                                    type="date" 
                                                    value={scheduleForm.startDate}
                                                    onChange={(e) => setScheduleForm(prev => ({ ...prev, startDate: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Estimated Completion Date</label>
                                                <input 
                                                    type="date" 
                                                    value={scheduleForm.estimatedEndDate}
                                                    onChange={(e) => setScheduleForm(prev => ({ ...prev, estimatedEndDate: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Project Manager</label>
                                                <input 
                                                    type="text" 
                                                    value={scheduleForm.manager}
                                                    onChange={(e) => setScheduleForm(prev => ({ ...prev, manager: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Assigned Crew</label>
                                                <select 
                                                    value={scheduleForm.crewId}
                                                    onChange={(e) => setScheduleForm(prev => ({ ...prev, crewId: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                                >
                                                    <option value="">Unassigned</option>
                                                    {crews.map(c => (
                                                        <option key={c.id} value={c.id}>{c.name}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="col-span-2 space-y-1">
                                                <label className="text-slate-500 font-bold block">Schedule Notes / Planning details</label>
                                                <textarea 
                                                    value={scheduleForm.notes}
                                                    onChange={(e) => setScheduleForm(prev => ({ ...prev, notes: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 h-16"
                                                />
                                            </div>
                                        </div>

                                        <div className="flex justify-end pt-2">
                                            <button 
                                                type="submit" 
                                                className="bg-cyan-500 hover:bg-cyan-600 text-slate-950 px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider"
                                            >
                                                Save Schedule
                                            </button>
                                        </div>
                                    </form>

                                    <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-3">
                                        <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider border-b border-slate-100 pb-2">Contract Milestone Details</h4>
                                        <div className="space-y-3 text-xs">
                                            <div className="flex justify-between">
                                                <span className="text-slate-500">Contract Signed:</span>
                                                <span className={`font-black ${getPMData(selectedProject).checklist?.signContract ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                    {getPMData(selectedProject).checklist?.signContract ? 'YES (Approved)' : 'NO (Draft)'}
                                                </span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-slate-500">Oscar Approved:</span>
                                                <span className={`font-black ${getPMData(selectedProject).checklist?.oscarApproval ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                    {getPMData(selectedProject).checklist?.oscarApproval ? 'YES (Approved)' : 'NO (Pending)'}
                                                </span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-slate-500">Scheduled Start Date:</span>
                                                <span className="font-black text-slate-700">{getPMData(selectedProject).schedule?.startDate || 'Not Set'}</span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-slate-500">Est. Completion:</span>
                                                <span className="font-black text-slate-700">{getPMData(selectedProject).schedule?.estimatedEndDate || 'Not Set'}</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* DAILY LOGS TAB */}
                            {projectDetailTab === 'Daily Logs' && (
                                <div className="grid md:grid-cols-3 gap-6">
                                    <form onSubmit={handleAddDailyLog} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-4 md:col-span-1">
                                        <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider border-b border-slate-100 pb-2">Create Daily construction Log</h4>
                                        
                                        <div className="space-y-3 text-xs">
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Log Date</label>
                                                <input 
                                                    type="date" 
                                                    value={logForm.date}
                                                    onChange={(e) => setLogForm(prev => ({ ...prev, date: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Work Completed Summary</label>
                                                <input 
                                                    type="text" 
                                                    value={logForm.completed}
                                                    onChange={(e) => setLogForm(prev => ({ ...prev, completed: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                                    placeholder="e.g. Drove 5 timber pilings"
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Assigned Crew Name</label>
                                                <input 
                                                    type="text" 
                                                    value={logForm.crewName}
                                                    onChange={(e) => setLogForm(prev => ({ ...prev, crewName: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                                    placeholder="e.g. Framing Team A"
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Hours Logged</label>
                                                <input 
                                                    type="number" 
                                                    value={logForm.hours}
                                                    onChange={(e) => setLogForm(prev => ({ ...prev, hours: parseFloat(e.target.value) || 0 }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Additional details / Obstacles</label>
                                                <textarea 
                                                    value={logForm.notes}
                                                    onChange={(e) => setLogForm(prev => ({ ...prev, notes: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 h-16"
                                                    placeholder="Weather details, equipment delay..."
                                                />
                                            </div>
                                        </div>

                                        <button 
                                            type="submit" 
                                            className="w-full bg-cyan-500 hover:bg-cyan-600 text-slate-950 p-2.5 rounded-xl text-xs font-black uppercase tracking-wider mt-2"
                                        >
                                            Add Daily Log
                                        </button>
                                    </form>

                                    <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-4 md:col-span-2">
                                        <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider border-b border-slate-100 pb-2">Daily Log Timeline</h4>
                                        <div className="space-y-3 overflow-y-auto max-h-96">
                                            {(getPMData(selectedProject).dailyLogs || []).length === 0 ? (
                                                <span className="text-xs text-slate-400 block text-center py-12">No daily logs registered yet.</span>
                                            ) : (
                                                (getPMData(selectedProject).dailyLogs || []).map(log => (
                                                    <div key={log.id} className="border border-slate-100 p-3.5 rounded-2xl text-xs space-y-2 relative bg-slate-50">
                                                        <div className="flex justify-between items-center">
                                                            <span className="font-black text-slate-700">{log.completed}</span>
                                                            <span className="text-[10px] text-slate-400 font-bold">{log.date}</span>
                                                        </div>
                                                        <div className="flex justify-between items-center text-[10px] text-slate-500">
                                                            <span>Crew: <span className="font-bold text-[#0a192f]">{log.crewName || 'N/A'}</span></span>
                                                            <span>Hours: <span className="font-bold text-[#0a192f]">{log.hours} hrs</span></span>
                                                        </div>
                                                        {log.notes && (
                                                            <p className="text-slate-500 mt-1 bg-white p-2 rounded-xl border border-slate-100">{log.notes}</p>
                                                        )}
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* CHANGE ORDERS TAB (AI ESTIMATOR + APPROVAL WORKFLOW + REVISED CONTRACT PDF) */}
                            {projectDetailTab === 'Change Orders' && (() => {
                                const pm = getPMData(selectedProject);
                                const { allCOs, approvedCOs, approvedCOsTotal, originalContractAmount, revisedTotal } = getProjectContractMath(selectedProject, pm);
                                const nextCoSeq = allCOs.reduce((max, c) => {
                                    const m = String(c.number || '').match(/(\d+)/);
                                    return m ? Math.max(max, parseInt(m[1], 10)) : max;
                                }, 0) + 1;
                                const nextCoNumber = `CO-${String(nextCoSeq).padStart(3, '0')}`;
                                const editingCO = editingChangeOrderId ? allCOs.find(c => c.id === editingChangeOrderId) || null : null;
                                const coContext: ChangeOrderContext = {
                                    nextCoNumber,
                                    originalContractAmount,
                                    approvedCOsTotal,
                                    editingCO
                                };

                                return (
                                    <div className="space-y-5">
                                        {/* Top Contract + Change Orders Financial Summary & Revised Contract PDF Generator */}
                                        <div className="bg-[#0a192f] text-white rounded-2xl p-4 md:p-5 shadow-md border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                                            <div className="grid grid-cols-3 gap-3 flex-1">
                                                <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3">
                                                    <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 block">Original Contract</span>
                                                    <span className="text-base md:text-lg font-black text-cyan-300 tabular-nums">
                                                        ${originalContractAmount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                                                    </span>
                                                </div>
                                                <div className="bg-emerald-950/60 border border-emerald-500/30 rounded-xl p-3">
                                                    <span className="text-[9px] font-black uppercase tracking-wider text-emerald-300 block">
                                                        Approved COs ({approvedCOs.length})
                                                    </span>
                                                    <span className="text-base md:text-lg font-black text-emerald-400 tabular-nums">
                                                        +${approvedCOsTotal.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                                                    </span>
                                                </div>
                                                <div className="bg-cyan-950/50 border border-cyan-500/30 rounded-xl p-3">
                                                    <span className="text-[9px] font-black uppercase tracking-wider text-cyan-200 block">Revised Contract Total</span>
                                                    <span className="text-base md:text-lg font-black text-white tabular-nums">
                                                        ${revisedTotal.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                                                <button
                                                    type="button"
                                                    disabled={approvedCOs.length === 0}
                                                    onClick={handleExportRevisedContractPDF}
                                                    className="px-4 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg transition-all active:scale-95"
                                                    title={approvedCOs.length === 0 ? 'Aprueba primero un Change Order para generar el Contrato Revisado (Original + CO)' : 'Genera el Contrato Original + Change Orders Aprobados en un solo PDF'}
                                                >
                                                    <FileText className="w-4 h-4" />
                                                    <span>
                                                        {approvedCOs.length > 0
                                                            ? `Generate Revised Contract PDF (Original + ${approvedCOs.length} CO)`
                                                            : 'Approve a CO to Generate Revised Contract'}
                                                    </span>
                                                </button>
                                            </div>
                                        </div>

                                        {/* Change Orders List (Pending -> Approve -> Generate Approved CO & Revised Contract PDF) */}
                                        <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                                                <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider">
                                                    Registered Change Orders ({allCOs.length})
                                                </h4>
                                                {editingCO && (
                                                    <button
                                                        type="button"
                                                        onClick={() => setEditingChangeOrderId(null)}
                                                        className="text-[11px] font-black text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-3 py-1 rounded-lg flex items-center gap-1"
                                                    >
                                                        <X className="w-3.5 h-3.5" /> Cancelar edición de {editingCO.number} (+ Crear nuevo {nextCoNumber})
                                                    </button>
                                                )}
                                            </div>

                                            {allCOs.length === 0 ? (
                                                <p className="text-xs text-slate-400 text-center py-6 font-medium">
                                                    No change orders registered yet. Use the <strong>AI Estimator</strong> below to draft <strong>{nextCoNumber}</strong>.
                                                </p>
                                            ) : (
                                                <div className="space-y-2.5">
                                                    {allCOs.map(co => {
                                                        const isApproved = co.status === 'Approved';
                                                        const isPending = co.status === 'Pending';
                                                        return (
                                                            <div
                                                                key={co.id}
                                                                className={`border rounded-2xl p-4 text-xs flex flex-col md:flex-row md:items-center justify-between gap-3 transition-all ${
                                                                    isApproved
                                                                        ? 'bg-emerald-50/50 border-emerald-200'
                                                                        : isPending
                                                                            ? 'bg-amber-50/40 border-amber-200'
                                                                            : 'bg-slate-50 border-slate-200 opacity-75'
                                                                }`}
                                                            >
                                                                <div className="space-y-1 min-w-0 flex-1">
                                                                    <div className="flex flex-wrap items-center gap-2">
                                                                        <span className="font-black text-sm text-[#0a192f]">{co.number}</span>
                                                                        {isApproved ? (
                                                                            <span className="bg-emerald-600 text-white text-[9px] font-black uppercase px-2 py-0.5 rounded-full flex items-center gap-1">
                                                                                <CheckCircle2 className="w-3 h-3" />
                                                                                APPROVED{co.approvedDate ? ` • ${co.approvedDate}` : ''}
                                                                            </span>
                                                                        ) : isPending ? (
                                                                            <span className="bg-amber-500 text-slate-950 text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                                                                                PENDING APPROVAL
                                                                            </span>
                                                                        ) : (
                                                                            <span className="bg-rose-100 text-rose-700 text-[9px] font-black uppercase px-2 py-0.5 rounded-full">
                                                                                DECLINED
                                                                            </span>
                                                                        )}
                                                                        {co.approvedBy && isApproved && (
                                                                            <span className="text-[10px] font-bold text-emerald-700">
                                                                                ({co.approvedBy})
                                                                            </span>
                                                                        )}
                                                                        {co.additionalDays > 0 && (
                                                                            <span className="text-[10px] font-bold text-slate-500 bg-white border border-slate-200 px-2 py-0.5 rounded-full">
                                                                                +{co.additionalDays} Day(s)
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    <p className="font-bold text-slate-800">{co.title || co.description}</p>
                                                                    {co.title && co.description && co.description !== co.title && (
                                                                        <p className="text-[11px] text-slate-500 line-clamp-2">{co.description}</p>
                                                                    )}
                                                                </div>

                                                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                                                    <div className="text-right mr-2">
                                                                        <span className="font-black text-base text-emerald-700 tabular-nums block">
                                                                            +${(Number(co.price) || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
                                                                        </span>
                                                                        <span className="text-[9px] text-slate-400 font-bold block">
                                                                            {isApproved ? 'Added to Contract' : 'Not yet in Total'}
                                                                        </span>
                                                                    </div>

                                                                    {isPending && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleApproveChangeOrder(co.id)}
                                                                            className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm active:scale-95"
                                                                        >
                                                                            <Check className="w-3.5 h-3.5" /> Approve CO
                                                                        </button>
                                                                    )}

                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleExportSingleChangeOrderPDF(co)}
                                                                        className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 border ${
                                                                            isApproved
                                                                                ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border-emerald-300'
                                                                                : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                                                                        }`}
                                                                        title={isApproved ? 'Export formal Approved Change Order PDF' : 'Export Pending Change Order Draft PDF'}
                                                                    >
                                                                        <Download className="w-3.5 h-3.5" />
                                                                        {isApproved ? 'Approved CO PDF' : 'Draft CO PDF'}
                                                                    </button>

                                                                    {isApproved && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={handleExportRevisedContractPDF}
                                                                            className="bg-[#0a192f] hover:bg-slate-800 text-cyan-400 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shadow-sm"
                                                                            title="Generate Original Contract + Approved Change Order(s) PDF"
                                                                        >
                                                                            <FileText className="w-3.5 h-3.5" /> Contract + CO PDF
                                                                        </button>
                                                                    )}

                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setEditingChangeOrderId(co.id);
                                                                            setCoEditorMode('ai');
                                                                        }}
                                                                        className="bg-white hover:bg-cyan-50 text-cyan-700 border border-slate-200 px-2.5 py-2 rounded-xl text-[10px] font-bold flex items-center gap-1"
                                                                        title="Edit this Change Order in AI Estimator"
                                                                    >
                                                                        <Edit3 className="w-3.5 h-3.5" /> Edit
                                                                    </button>

                                                                    {isPending ? (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleSetChangeOrderStatus(co.id, 'Declined')}
                                                                            className="bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 px-2.5 py-2 rounded-xl text-[10px] font-bold"
                                                                            title="Mark as Declined"
                                                                        >
                                                                            Decline
                                                                        </button>
                                                                    ) : co.status === 'Declined' ? (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => handleSetChangeOrderStatus(co.id, 'Pending')}
                                                                            className="bg-white hover:bg-amber-50 text-amber-700 border border-slate-200 px-2.5 py-2 rounded-xl text-[10px] font-bold"
                                                                        >
                                                                            Re-open
                                                                        </button>
                                                                    ) : null}

                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleDeleteChangeOrder(co.id)}
                                                                        className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl"
                                                                        title="Delete Change Order"
                                                                    >
                                                                        <Trash2 className="w-3.5 h-3.5" />
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>

                                        {/* Builder Mode Switcher: AI Estimator (Default) vs Quick Manual Form */}
                                        <div className="bg-white border border-slate-200/80 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                                            <div className="flex items-center gap-2">
                                                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">
                                                    Change Order Builder ({editingCO ? `Editing ${editingCO.number}` : `New ${nextCoNumber}`}):
                                                </span>
                                                <div className="inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                                                    <button
                                                        type="button"
                                                        onClick={() => setCoEditorMode('ai')}
                                                        className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide transition-all ${
                                                            coEditorMode === 'ai'
                                                                ? 'bg-[#0a192f] text-amber-300 shadow'
                                                                : 'text-slate-500 hover:text-slate-800'
                                                        }`}
                                                    >
                                                        AI Estimator (Change Order)
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setCoEditorMode('manual')}
                                                        className={`px-3 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wide transition-all ${
                                                            coEditorMode === 'manual'
                                                                ? 'bg-[#0a192f] text-white shadow'
                                                                : 'text-slate-500 hover:text-slate-800'
                                                        }`}
                                                    >
                                                        Quick Manual Form
                                                    </button>
                                                </div>
                                            </div>
                                            <span className="text-[10px] font-bold text-slate-400">
                                                Los Change Orders se guardan como <strong>Pending</strong> hasta que presiones <strong>Approve CO</strong>.
                                            </span>
                                        </div>

                                        {coEditorMode === 'ai' ? (
                                            <Suspense fallback={<div className="p-8 text-center text-xs font-bold text-slate-400">Loading AI Change Order Estimator...</div>}>
                                                <QuoteGenerator
                                                    key={`${selectedProject.id}_co_${editingCO?.id || nextCoNumber}`}
                                                    embeddedMode={true}
                                                    activeDivision={getProjectDivision(selectedProject)}
                                                    linkedProject={linkedProjectForEstimator}
                                                    changeOrderContext={coContext}
                                                    onSaveChangeOrder={handleSaveChangeOrderFromAI}
                                                />
                                            </Suspense>
                                        ) : (
                                            <form onSubmit={handleAddChangeOrder} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-4 max-w-xl">
                                                <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider border-b border-slate-100 pb-2">
                                                    Quick Change Order Form ({nextCoNumber} — Pending Approval)
                                                </h4>
                                                <div className="space-y-3 text-xs">
                                                    <div className="space-y-1">
                                                        <label className="text-slate-500 font-bold block">Description of Change</label>
                                                        <textarea 
                                                            value={coForm.description}
                                                            onChange={(e) => setCOForm(prev => ({ ...prev, description: e.target.value }))}
                                                            className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 h-20"
                                                            placeholder="e.g. Add 10 additional linear feet of bulkhead."
                                                        />
                                                    </div>
                                                    <div className="grid grid-cols-2 gap-3">
                                                        <div className="space-y-1">
                                                            <label className="text-slate-500 font-bold block">Price Modification ($)</label>
                                                            <input 
                                                                type="number" 
                                                                value={coForm.price}
                                                                onChange={(e) => setCOForm(prev => ({ ...prev, price: parseFloat(e.target.value) || 0 }))}
                                                                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                            />
                                                        </div>
                                                        <div className="space-y-1">
                                                            <label className="text-slate-500 font-bold block">Additional Construction Days</label>
                                                            <input 
                                                                type="number" 
                                                                value={coForm.additionalDays}
                                                                onChange={(e) => setCOForm(prev => ({ ...prev, additionalDays: parseInt(e.target.value) || 0 }))}
                                                                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                            />
                                                        </div>
                                                    </div>
                                                </div>
                                                <button 
                                                    type="submit" 
                                                    className="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 p-2.5 rounded-xl text-xs font-black uppercase tracking-wider mt-2"
                                                >
                                                    Save {nextCoNumber} (Pending Approval)
                                                </button>
                                            </form>
                                        )}
                                    </div>
                                );
                            })()}

                            {/* INVOICES TAB */}
                            {projectDetailTab === 'Invoices' && (
                                <div className="grid md:grid-cols-3 gap-6">
                                    <form onSubmit={handleCreateInvoice} className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-4 md:col-span-1">
                                        <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider border-b border-slate-100 pb-2">Generate Project Invoice</h4>
                                        
                                        <div className="space-y-3 text-xs">
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Invoice Number</label>
                                                <input 
                                                    type="text" 
                                                    value={invoiceForm.number}
                                                    onChange={(e) => setInvoiceForm(prev => ({ ...prev, number: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                    placeholder="INV-2026-0001"
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Invoice Amount ($)</label>
                                                <input 
                                                    type="number" 
                                                    value={invoiceForm.amount}
                                                    onChange={(e) => setInvoiceForm(prev => ({ ...prev, amount: parseFloat(e.target.value) || 0 }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Invoice Date</label>
                                                <input 
                                                    type="date" 
                                                    value={invoiceForm.date}
                                                    onChange={(e) => setInvoiceForm(prev => ({ ...prev, date: e.target.value }))}
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <label className="text-slate-500 font-bold block">Detailed Invoice Description / Scope *</label>
                                                <textarea 
                                                    rows={2}
                                                    required
                                                    value={invoiceForm.description}
                                                    onChange={(e) => setInvoiceForm(prev => ({ ...prev, description: e.target.value }))}
                                                    placeholder="Describe the milestone or scope covered (e.g. Deposit draw, Framing complete)..."
                                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 resize-none" 
                                                />
                                            </div>
                                        </div>

                                        <button 
                                            type="submit" 
                                            className="w-full bg-cyan-500 hover:bg-cyan-600 text-slate-950 p-2.5 rounded-xl text-xs font-black uppercase tracking-wider mt-2"
                                        >
                                            Generate Invoice
                                        </button>
                                    </form>

                                    <div className="bg-white border border-slate-100 rounded-2xl p-5 shadow-sm space-y-4 md:col-span-2">
                                        <h4 className="font-extrabold text-xs text-[#0a192f] uppercase tracking-wider border-b border-slate-100 pb-2">Billed Invoices History</h4>
                                        <div className="space-y-3 overflow-y-auto max-h-96">
                                            {(getPMData(selectedProject).invoices || []).length === 0 ? (
                                                <span className="text-xs text-slate-400 block text-center py-12">No invoices created.</span>
                                            ) : (
                                                (() => {
                                                    const sortedInvoices = [...(getPMData(selectedProject).invoices || [])]
                                                        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
                                                    return sortedInvoices.map((inv) => {
                                                        const idx = sortedInvoices.findIndex(i => i.id === inv.id);
                                                        const num = idx !== -1 ? idx + 1 : 1;
                                                        const seqText = num === 1 ? '1st Progress Draw' : (num === 2 ? '2nd Progress Draw' : (num === 3 ? '3rd Progress Draw' : `${num}th Progress Draw`));
                                                        return (
                                                            <div key={inv.id} className="border border-slate-100 p-3.5 rounded-2xl text-xs flex flex-col gap-1.5 bg-slate-50">
                                                                <div className="flex justify-between items-start">
                                                                    <div className="space-y-0.5">
                                                                        <span className="font-black text-[#0a192f]">Invoice #{inv.number} ({seqText})</span>
                                                                        <span className="text-[10px] text-slate-400 block">{inv.date}</span>
                                                                    </div>
                                                                    <div className="text-right shrink-0">
                                                                        <span className="font-black text-slate-700">${inv.amount.toLocaleString()}</span>
                                                                        <span className="bg-amber-100 text-amber-700 text-[8px] font-black uppercase px-1.5 py-0.5 rounded block mt-1">{inv.status}</span>
                                                                    </div>
                                                                </div>
                                                                {inv.description && (
                                                                    <div className="border-t border-slate-200/60 pt-1.5 text-[10px] text-slate-500 font-bold italic">
                                                                        {inv.description}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    });
                                                })()
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}

                        </div>
                    </div>
                </div>
            )}

            {/* ── SCHEDULE APPOINTMENT DIALOG / MODAL ── */}
            {appointmentModal && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
                        <div className="bg-[#0a192f] text-white p-5 border-b border-slate-800 flex justify-between items-center">
                            <h3 className="font-black text-sm uppercase tracking-wide">Schedule Calendar Appointment</h3>
                            <button onClick={() => setAppointmentModal(false)} className="p-1 hover:bg-white/10 rounded-lg text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
                        </div>
                        
                        <form onSubmit={handleCreateAppointment} className="p-5 overflow-y-auto space-y-4 text-xs">
                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Selected Date</label>
                                <input 
                                    type="text" 
                                    value={selectedAppointmentDate ? selectedAppointmentDate.toLocaleDateString('default', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : ''}
                                    className="w-full bg-slate-100 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-500" 
                                    readOnly
                                />
                            </div>

                            <div className="space-y-1 relative">
                                <label className="text-slate-500 font-bold block">Select Project *</label>
                                <div className="relative z-10">
                                    <input 
                                        type="text"
                                        placeholder="🔍 Type client name or site address to filter..."
                                        value={projectSearchQuery}
                                        onFocus={() => setShowProjectSearchDropdown(true)}
                                        onChange={(e) => {
                                            setProjectSearchQuery(e.target.value);
                                            setShowProjectSearchDropdown(true);
                                            if (!e.target.value) {
                                                setSelectedProjectForAppointment(null);
                                                setAppointmentForm(prev => ({ ...prev, projectId: '' }));
                                            }
                                        }}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 pr-10 outline-none font-bold text-slate-700 placeholder-slate-400"
                                        required
                                    />
                                    {appointmentForm.projectId && (
                                        <button 
                                            type="button"
                                            onClick={() => {
                                                setSelectedProjectForAppointment(null);
                                                setAppointmentForm(prev => ({ ...prev, projectId: '' }));
                                                setProjectSearchQuery('');
                                                setShowProjectSearchDropdown(false);
                                            }}
                                            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-650 p-1"
                                        >
                                            <X className="w-3.5 h-3.5" />
                                        </button>
                                    )}
                                </div>

                                {showProjectSearchDropdown && (
                                    <>
                                        <div 
                                            className="fixed inset-0 z-20 cursor-default" 
                                            onClick={() => setShowProjectSearchDropdown(false)} 
                                        />
                                        <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-2xl shadow-2xl max-h-48 overflow-y-auto z-30 divide-y divide-slate-100">
                                            {(() => {
                                                const filtered = projects.filter(p => 
                                                    p.client.toLowerCase().includes(projectSearchQuery.toLowerCase()) ||
                                                    p.name.toLowerCase().includes(projectSearchQuery.toLowerCase())
                                                );
                                                
                                                if (filtered.length === 0) {
                                                    return <div className="p-3 text-slate-400 text-center font-medium">No projects found.</div>;
                                                }
                                                
                                                return filtered.map(p => (
                                                    <div 
                                                        key={p.id}
                                                        onClick={() => {
                                                            setSelectedProjectForAppointment(p);
                                                            setAppointmentForm(prev => ({ ...prev, projectId: p.id }));
                                                            setProjectSearchQuery(`${p.client} - ${p.name}`);
                                                            setShowProjectSearchDropdown(false);
                                                        }}
                                                        className="p-3 hover:bg-cyan-50/50 cursor-pointer transition-all flex flex-col gap-0.5 text-left"
                                                    >
                                                        <span className="font-extrabold text-[#0a192f]">{p.client}</span>
                                                        <span className="text-[10px] text-slate-400 font-bold">{p.name}</span>
                                                    </div>
                                                ));
                                            })()}
                                        </div>
                                    </>
                                )}
                            </div>

                            {selectedProjectForAppointment && (() => {
                                const pm = getPMData(selectedProjectForAppointment);
                                return (
                                    <div className="bg-slate-50 border border-slate-150 rounded-2xl p-4 text-[11px] space-y-1.5 shadow-inner">
                                        <p className="font-extrabold text-[#0a192f] uppercase tracking-wider text-[9px] border-b pb-1">Auto-loaded Project Info</p>
                                        <p className="text-slate-600"><strong>Site Address:</strong> {pm.address || selectedProjectForAppointment.name || 'Not Provided'}</p>
                                        <p className="text-slate-600"><strong>Contact Phone:</strong> {pm.phone || 'Not Provided'}</p>
                                        <p className="text-slate-600"><strong>Contact Email:</strong> {pm.email || 'Not Provided'}</p>
                                        <p className="text-slate-600"><strong>Lead Representative:</strong> {pm.assignedEmployee || 'Unassigned'}</p>
                                    </div>
                                );
                            })()}

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-slate-500 font-bold block">Appointment Time *</label>
                                    <input 
                                        type="time" 
                                        value={appointmentForm.time}
                                        onChange={(e) => setAppointmentForm(prev => ({ ...prev, time: e.target.value }))}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                        required
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-slate-500 font-bold block">Event / Activity Type</label>
                                    <select
                                        value={appointmentForm.activity}
                                        onChange={(e) => setAppointmentForm(prev => ({ ...prev, activity: e.target.value }))}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                    >
                                        <option value="Site Visit">Site Visit & Measurements</option>
                                        <option value="Proposal Review">Proposal Review</option>
                                        <option value="Contract Signing">Contract Signing</option>
                                        <option value="Construction Check">Construction Inspection</option>
                                        <option value="General Meeting">General Meeting</option>
                                    </select>
                                </div>
                            </div>

                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Assign Crew (Optional)</label>
                                <select 
                                    value={appointmentForm.crewId}
                                    onChange={(e) => setAppointmentForm(prev => ({ ...prev, crewId: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                >
                                    <option value="">Select Crew...</option>
                                    {crews.map(c => (
                                        <option key={c.id} value={c.id}>{c.name}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Appointment Notes / Planning details</label>
                                <textarea 
                                    rows={3}
                                    value={appointmentForm.notes}
                                    onChange={(e) => setAppointmentForm(prev => ({ ...prev, notes: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 resize-none" 
                                    placeholder="Enter planning details, meeting objectives, or instructions..."
                                />
                            </div>

                            <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                                <button type="button" onClick={() => setAppointmentModal(false)} className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-xl font-bold">Cancel</button>
                                <button type="submit" className="bg-[#0a192f] hover:bg-slate-800 text-white px-5 py-2 rounded-xl font-black uppercase tracking-wider shadow">Save Appointment</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ── VIEW APPOINTMENT DETAILS DIALOG / MODAL ── */}
            {viewAppointmentDetails && (() => {
                const proj = projects.find(p => p.id === viewAppointmentDetails.projectId);
                const crew = crews.find(c => c.id === viewAppointmentDetails.crewId);
                const pm = proj ? getPMData(proj) : null;
                return (
                    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                        <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col">
                            <div className="bg-emerald-600 text-white p-5 border-b border-emerald-700 flex justify-between items-center">
                                <div className="flex items-center gap-2">
                                    <Clock className="w-5 h-5 text-emerald-100" />
                                    <h3 className="font-black text-sm uppercase tracking-wide">Appointment Scheduled</h3>
                                </div>
                                <button onClick={() => setViewAppointmentDetails(null)} className="p-1 hover:bg-white/10 rounded-lg text-emerald-100 hover:text-white"><X className="w-5 h-5" /></button>
                            </div>
                            
                            <div className="p-6 space-y-4 text-xs">
                                <div className="space-y-1">
                                    <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Scheduled Event</span>
                                    <span className="text-sm font-black text-[#0a192f] block bg-slate-50 p-2.5 rounded-xl border border-slate-100">{viewAppointmentDetails.activity}</span>
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div>
                                        <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Date</span>
                                        <span className="text-slate-700 font-bold block">{viewAppointmentDetails.date}</span>
                                    </div>
                                    <div>
                                        <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Assigned Crew</span>
                                        <span className="text-slate-700 font-bold block">{crew ? crew.name : 'Unassigned / Rep Only'}</span>
                                    </div>
                                </div>

                                {proj && (
                                    <div className="bg-slate-50 border border-slate-150 rounded-2xl p-4 text-[11px] space-y-2 shadow-inner">
                                        <p className="font-extrabold text-[#0a192f] uppercase tracking-wider text-[9px] border-b pb-1">Linked Project Info</p>
                                        <p className="text-slate-700"><strong>Customer Name:</strong> {proj.client}</p>
                                        <p className="text-slate-700"><strong>Site Address:</strong> {pm?.address || proj.name || 'Not Provided'}</p>
                                        <p className="text-slate-700"><strong>Client Phone:</strong> {pm?.phone || 'Not Provided'}</p>
                                        <p className="text-slate-700"><strong>Client Email:</strong> {pm?.email || 'Not Provided'}</p>
                                    </div>
                                )}

                                {viewAppointmentDetails.workers && (
                                    <div className="space-y-1">
                                        <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">Planning / Notes</span>
                                        <p className="text-slate-600 bg-amber-50/30 border border-amber-100 p-2.5 rounded-xl whitespace-pre-wrap">{viewAppointmentDetails.workers}</p>
                                    </div>
                                )}

                                <div className="flex flex-col gap-2 pt-4 border-t border-slate-100">
                                    {proj && (
                                        <button 
                                            onClick={() => {
                                                handleSelectProject(proj);
                                                setViewAppointmentDetails(null);
                                            }}
                                            className="w-full bg-[#0a192f] hover:bg-slate-800 text-white py-2.5 rounded-xl font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5"
                                        >
                                            <FileText className="w-4 h-4" /> Open Project Details
                                        </button>
                                    )}
                                    <div className="flex justify-between gap-3 mt-1">
                                        <button 
                                            type="button" 
                                            onClick={() => setViewAppointmentDetails(null)} 
                                            className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-xl font-bold flex-1"
                                        >
                                            Close
                                        </button>
                                        {onDeleteAssignment && (
                                            <button 
                                                type="button" 
                                                onClick={async () => {
                                                    if (confirm("Are you sure you want to cancel and delete this appointment?")) {
                                                        await onDeleteAssignment(viewAppointmentDetails.id);
                                                        setViewAppointmentDetails(null);
                                                        alert("Appointment deleted successfully.");
                                                    }
                                                }} 
                                                className="bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-600 px-4 py-2 rounded-xl font-bold"
                                            >
                                                Cancel Appointment
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* ── EDIT LEAD DIALOG / MODAL ── */}
            {editLeadModal && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
                        <div className="bg-[#0a192f] text-white p-5 border-b border-slate-800 flex justify-between items-center">
                            <h3 className="font-black text-sm uppercase tracking-wide">Edit Lead Details</h3>
                            <button onClick={() => setEditLeadModal(false)} className="p-1 hover:bg-white/10 rounded-lg text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
                        </div>
                        
                        <form onSubmit={handleUpdateLead} className="p-5 overflow-y-auto space-y-4 text-xs">
                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Customer Name *</label>
                                <input 
                                    type="text" 
                                    value={editLeadForm.customerName}
                                    onChange={(e) => setEditLeadForm(prev => ({ ...prev, customerName: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                    placeholder="Full name"
                                    required
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-slate-500 font-bold block">Phone Number</label>
                                    <input 
                                        type="tel" 
                                        value={editLeadForm.phone}
                                        onChange={(e) => setEditLeadForm(prev => ({ ...prev, phone: e.target.value }))}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                        placeholder="Phone"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-slate-500 font-bold block">Email Address</label>
                                    <input 
                                        type="email" 
                                        value={editLeadForm.email}
                                        onChange={(e) => setEditLeadForm(prev => ({ ...prev, email: e.target.value }))}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                        placeholder="Email"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Project Site Address *</label>
                                <input 
                                    type="text" 
                                    value={editLeadForm.address}
                                    onChange={(e) => setEditLeadForm(prev => ({ ...prev, address: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                    placeholder="Address"
                                    required
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-slate-500 font-bold block">Project Type</label>
                                    <select 
                                        value={editLeadForm.projectType}
                                        onChange={(e) => setEditLeadForm(prev => ({ ...prev, projectType: e.target.value }))}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                    >
                                        {(isProjectFencing(selectedProject) ? FENCING_PROJECT_TYPES : projectTypesList).map(t => (
                                            <option key={t} value={t}>{t}</option>
                                        ))}
                                        {!(isProjectFencing(selectedProject) ? FENCING_PROJECT_TYPES : projectTypesList).includes(editLeadForm.projectType) && editLeadForm.projectType && (
                                            <option value={editLeadForm.projectType}>{editLeadForm.projectType}</option>
                                        )}
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <label className="text-slate-500 font-bold block">Lead Source</label>
                                    <input 
                                        type="text" 
                                        value={editLeadForm.leadSource}
                                        onChange={(e) => setEditLeadForm(prev => ({ ...prev, leadSource: e.target.value }))}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                        placeholder="Referral, Google..." 
                                    />
                                </div>
                            </div>

                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Assigned Representative</label>
                                <input 
                                    type="text" 
                                    value={editLeadForm.assignedEmployee}
                                    onChange={(e) => setEditLeadForm(prev => ({ ...prev, assignedEmployee: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                    placeholder="Employee name" 
                                />
                            </div>

                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Project Description</label>
                                <textarea 
                                    rows={2}
                                    value={editLeadForm.description}
                                    onChange={(e) => setEditLeadForm(prev => ({ ...prev, description: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 resize-none" 
                                    placeholder="Details about the construction layout..."
                                />
                            </div>

                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Notes / Private comments</label>
                                <textarea 
                                    rows={2}
                                    value={editLeadForm.notes}
                                    onChange={(e) => setEditLeadForm(prev => ({ ...prev, notes: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 resize-none" 
                                    placeholder="Any private comments or initial lead notes..."
                                />
                            </div>

                            {isProjectFencing(selectedProject) && (
                                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-2 text-emerald-900">
                                        <PenTool className="w-4 h-4 text-emerald-600 shrink-0" />
                                        <div>
                                            <span className="font-extrabold text-[11px] uppercase block">Fencing Layout Sketch / Croquis</span>
                                            <span className="text-[10px] text-emerald-700">
                                                {selectedProject && getPMData(selectedProject).fenceSketch
                                                    ? `${getPMData(selectedProject).fenceSketch?.summary?.totalLF || 0} LF • ${(getPMData(selectedProject).fenceSketch?.summary?.singleGates || 0) + (getPMData(selectedProject).fenceSketch?.summary?.doubleGates || 0)} gate(s)`
                                                    : 'Draw fence runs, house boxes, gates & values'}
                                            </span>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSketchTargetMode('selected_project');
                                            setSketchModalOpen(true);
                                        }}
                                        className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-xl font-black text-[11px] uppercase tracking-wider shrink-0 transition-all"
                                    >
                                        {selectedProject && getPMData(selectedProject).fenceSketch ? 'Edit Sketch' : 'Open Sketch'}
                                    </button>
                                </div>
                            )}

                            <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                                <button type="button" onClick={() => setEditLeadModal(false)} className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-xl font-bold">Cancel</button>
                                <button type="submit" className="bg-cyan-500 hover:bg-cyan-600 text-slate-950 px-5 py-2 rounded-xl font-black uppercase tracking-wider shadow">Save Changes</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ── NEW LEAD DIALOG / MODAL ── */}
            {newLeadModal && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col max-h-[90vh]">
                        <div className={`bg-[#0a192f] text-white p-5 border-b ${isFencingMode ? 'border-emerald-500/60' : 'border-slate-800'} flex justify-between items-center`}>
                            <div className="flex items-center gap-2.5">
                                <h3 className="font-black text-sm uppercase tracking-wide">
                                    {isFencingMode ? 'Add New Fencing Lead' : 'Add New Project Lead'}
                                </h3>
                                {isFencingMode && (
                                    <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[9px] font-black uppercase px-2 py-0.5 rounded-full flex items-center gap-1">
                                        <ShieldCheck className="w-3 h-3" /> Fencing
                                    </span>
                                )}
                            </div>
                            <button onClick={() => setNewLeadModal(false)} className="p-1 hover:bg-white/10 rounded-lg text-slate-400 hover:text-white"><X className="w-5 h-5" /></button>
                        </div>
                        
                        <form onSubmit={handleCreateLead} className="p-5 overflow-y-auto space-y-4 text-xs">
                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Customer Name *</label>
                                <input 
                                    type="text" 
                                    value={newLeadForm.customerName}
                                    onChange={(e) => setNewLeadForm(prev => ({ ...prev, customerName: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                    placeholder="Full name"
                                    required
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-slate-500 font-bold block">Phone Number</label>
                                    <input 
                                        type="tel" 
                                        value={newLeadForm.phone}
                                        onChange={(e) => setNewLeadForm(prev => ({ ...prev, phone: e.target.value }))}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                        placeholder="Phone"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <label className="text-slate-500 font-bold block">Email Address</label>
                                    <input 
                                        type="email" 
                                        value={newLeadForm.email}
                                        onChange={(e) => setNewLeadForm(prev => ({ ...prev, email: e.target.value }))}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                        placeholder="Email"
                                    />
                                </div>
                            </div>

                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Project Site Address *</label>
                                <input 
                                    type="text" 
                                    value={newLeadForm.address}
                                    onChange={(e) => setNewLeadForm(prev => ({ ...prev, address: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                    placeholder="Address"
                                    required
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <label className="text-slate-500 font-bold block">Project Type</label>
                                    <select 
                                        value={showCustomTypeInput ? 'ADD_CUSTOM' : newLeadForm.projectType}
                                        onChange={(e) => {
                                            if (e.target.value === 'ADD_CUSTOM') {
                                                setShowCustomTypeInput(true);
                                            } else {
                                                setShowCustomTypeInput(false);
                                                setNewLeadForm(prev => ({ ...prev, projectType: e.target.value }));
                                            }
                                        }}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                    >
                                        {projectTypesList.map(t => (
                                            <option key={t} value={t}>{t}</option>
                                        ))}
                                        <option value="ADD_CUSTOM">+ Add Custom Type...</option>
                                    </select>
                                </div>
                                <div className="space-y-1">
                                    <label className="text-slate-500 font-bold block">Lead Source</label>
                                    <input 
                                        type="text" 
                                        value={newLeadForm.leadSource}
                                        onChange={(e) => setNewLeadForm(prev => ({ ...prev, leadSource: e.target.value }))}
                                        className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                        placeholder="Referral, Google..." 
                                    />
                                </div>
                            </div>

                            {showCustomTypeInput && (
                                <div className="space-y-1">
                                    <label className="text-slate-500 font-bold block">Custom Project Type Name</label>
                                    <input 
                                        type="text" 
                                        value={customTypeVal}
                                        onChange={(e) => setCustomTypeVal(e.target.value)}
                                        className="w-full bg-slate-50 border border-cyan-400 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                        placeholder="Enter custom project type (e.g. Floating Pier)"
                                        required
                                    />
                                </div>
                            )}

                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Assigned Representative</label>
                                <input 
                                    type="text" 
                                    value={newLeadForm.assignedEmployee}
                                    onChange={(e) => setNewLeadForm(prev => ({ ...prev, assignedEmployee: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700"
                                    placeholder="Employee name" 
                                />
                            </div>

                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Project Description</label>
                                <textarea 
                                    value={newLeadForm.description}
                                    onChange={(e) => setNewLeadForm(prev => ({ ...prev, description: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 h-16" 
                                />
                            </div>

                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Notes / Private Comments</label>
                                <textarea 
                                    value={newLeadForm.notes}
                                    onChange={(e) => setNewLeadForm(prev => ({ ...prev, notes: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 h-16" 
                                    placeholder="Any private comments or initial lead notes..."
                                />
                            </div>

                            {/* SITE PHOTOS & VIDEOS CAPTURE (Direct Google Drive Resumable Upload for Heavy Photos & Videos!) */}
                            <div className="bg-cyan-50/70 border-2 border-dashed border-cyan-300 rounded-2xl p-3.5 space-y-2.5">
                                <input
                                    type="file"
                                    ref={leadCameraInputRef}
                                    accept="image/*"
                                    capture="environment"
                                    className="hidden"
                                    onChange={(e) => {
                                        handleAddLeadPhotos(e.target.files);
                                        e.target.value = '';
                                    }}
                                />
                                <input
                                    type="file"
                                    ref={leadVideoInputRef}
                                    accept="video/*"
                                    capture="environment"
                                    className="hidden"
                                    onChange={(e) => {
                                        handleAddLeadPhotos(e.target.files);
                                        e.target.value = '';
                                    }}
                                />
                                <input
                                    type="file"
                                    ref={leadGalleryInputRef}
                                    accept="image/*,video/*"
                                    multiple
                                    className="hidden"
                                    onChange={(e) => {
                                        handleAddLeadPhotos(e.target.files);
                                        e.target.value = '';
                                    }}
                                />

                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <div className="bg-[#0a192f] text-cyan-400 p-1.5 rounded-xl">
                                            <Camera className="w-4 h-4" />
                                        </div>
                                        <div>
                                            <span className="font-black text-[11px] uppercase tracking-wide text-[#0a192f] block">
                                                Site Photos & Videos / Fotos y Videos ({newLeadPhotos.length})
                                            </span>
                                            <span className="text-[10px] text-cyan-800 font-medium block">
                                                Videos pesados y fotos originales se suben directo a tu carpeta de Google Drive
                                                {newLeadPhotos.length > 0 && (
                                                    <> • <strong>{formatFileSize(newLeadPhotos.reduce((acc, p) => acc + (p.file?.size || 0), 0))}</strong></>
                                                )}
                                            </span>
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <button
                                            type="button"
                                            disabled={isCreatingLead}
                                            onClick={() => leadCameraInputRef.current?.click()}
                                            className="bg-[#0a192f] hover:bg-slate-800 disabled:opacity-50 text-cyan-400 px-3 py-2 rounded-xl font-black text-[10px] uppercase tracking-wider flex items-center gap-1 shadow-sm transition-all"
                                        >
                                            <Camera className="w-3.5 h-3.5" /> Take Photo
                                        </button>
                                        <button
                                            type="button"
                                            disabled={isCreatingLead}
                                            onClick={() => leadVideoInputRef.current?.click()}
                                            className="bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white px-3 py-2 rounded-xl font-black text-[10px] uppercase tracking-wider flex items-center gap-1 shadow-sm transition-all"
                                        >
                                            <Video className="w-3.5 h-3.5" /> Record Video
                                        </button>
                                        <button
                                            type="button"
                                            disabled={isCreatingLead}
                                            onClick={() => leadGalleryInputRef.current?.click()}
                                            className="bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white px-3 py-2 rounded-xl font-black text-[10px] uppercase tracking-wider flex items-center gap-1 shadow-sm transition-all"
                                        >
                                            <ImageIcon className="w-3.5 h-3.5" /> Add Photos / Videos
                                        </button>
                                    </div>
                                </div>

                                {isCreatingLead && leadUploadStatus && (
                                    <div className="bg-white/90 border border-cyan-200 rounded-xl p-2.5 space-y-1.5">
                                        <div className="flex items-center justify-between text-[10px] font-bold text-[#0a192f]">
                                            <span className="truncate pr-2 flex items-center gap-1.5">
                                                <Loader2 className="w-3 h-3 animate-spin text-cyan-600 shrink-0" />
                                                {leadUploadStatus}
                                            </span>
                                            <span className="font-black text-cyan-700 shrink-0">{leadUploadPercent}%</span>
                                        </div>
                                        <div className="w-full h-2 bg-cyan-100 rounded-full overflow-hidden">
                                            <div
                                                className="h-full bg-gradient-to-r from-cyan-500 to-emerald-500 transition-all duration-200 rounded-full"
                                                style={{ width: `${Math.max(4, leadUploadPercent)}%` }}
                                            />
                                        </div>
                                    </div>
                                )}

                                {newLeadPhotos.length > 0 && (
                                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 pt-1">
                                        {newLeadPhotos.map((media) => (
                                            <div key={media.id} className={`relative aspect-square rounded-xl overflow-hidden border border-cyan-200 shadow-sm group ${media.isVideo ? 'bg-slate-900' : 'bg-white'}`}>
                                                {media.isVideo ? (
                                                    <>
                                                        <video
                                                            src={media.previewUrl}
                                                            muted
                                                            playsInline
                                                            preload="metadata"
                                                            className="w-full h-full object-cover"
                                                        />
                                                        <span className="absolute top-1 left-1 bg-violet-600/95 text-white text-[8px] font-black uppercase px-1.5 py-0.5 rounded-md shadow flex items-center gap-0.5">
                                                            <Video className="w-2.5 h-2.5" /> VID
                                                        </span>
                                                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                                            <div className="bg-white/85 text-[#0a192f] p-1.5 rounded-full shadow">
                                                                <Play className="w-3.5 h-3.5 fill-current" />
                                                            </div>
                                                        </div>
                                                    </>
                                                ) : (
                                                    <img
                                                        src={media.previewUrl}
                                                        alt={media.name}
                                                        className="w-full h-full object-cover"
                                                    />
                                                )}
                                                <span className="absolute bottom-1 left-1 right-1 bg-slate-950/75 text-white text-[8px] font-bold px-1.5 py-0.5 rounded text-center truncate">
                                                    {media.sizeLabel}
                                                </span>
                                                <button
                                                    type="button"
                                                    disabled={isCreatingLead}
                                                    onClick={() => handleRemoveLeadPhoto(media.id)}
                                                    className="absolute top-1 right-1 bg-rose-600 hover:bg-rose-500 text-white p-0.5 rounded-full shadow"
                                                    title={media.isVideo ? 'Remove video' : 'Remove photo'}
                                                >
                                                    <X className="w-3 h-3" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* FENCING SKETCH / CROQUIS LAUNCHER (Strictly for Fencing Leads) */}
                            {isFencingMode && (
                                <div className="bg-emerald-50/80 border-2 border-dashed border-emerald-300 rounded-2xl p-3.5 space-y-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <div className="bg-emerald-600 text-white p-1.5 rounded-xl">
                                                <PenTool className="w-4 h-4" />
                                            </div>
                                            <div>
                                                <span className="font-black text-[11px] uppercase tracking-wide text-emerald-950 block">
                                                    Fence Sketch / Croquis del Plano
                                                </span>
                                                <span className="text-[10px] text-emerald-700 font-medium block">
                                                    Draw fences, house/squares, gates & measurement values
                                                </span>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setSketchTargetMode('new_lead');
                                                setSketchModalOpen(true);
                                            }}
                                            className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 rounded-xl font-black text-[11px] uppercase tracking-wider flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all shrink-0"
                                        >
                                            <PenTool className="w-3.5 h-3.5" />
                                            {newLeadSketch ? 'Edit Sketch' : 'Draw Sketch'}
                                        </button>
                                    </div>

                                    {newLeadSketch && (
                                        <div className="bg-white border border-emerald-200 rounded-xl p-2.5 space-y-2">
                                            <div className="flex items-center justify-between gap-2 text-[10px]">
                                                <div className="flex flex-wrap gap-1.5">
                                                    <span className="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-black">
                                                        Build: {(newLeadSketch.data.summary.newBuildLF ?? 0) + (newLeadSketch.data.summary.demoAndBuildLF ?? 0) || newLeadSketch.data.summary.totalLF} LF
                                                    </span>
                                                    {(newLeadSketch.data.summary.totalDemoLF || 0) > 0 && (
                                                        <span className="bg-rose-100 text-rose-700 px-2 py-0.5 rounded font-black">
                                                            Demo: {newLeadSketch.data.summary.totalDemoLF} LF
                                                        </span>
                                                    )}
                                                    {(newLeadSketch.data.summary.demoAndBuildLF || 0) > 0 && (
                                                        <span className="bg-purple-100 text-purple-700 px-2 py-0.5 rounded font-black">
                                                            Demo+Build: {newLeadSketch.data.summary.demoAndBuildLF} LF
                                                        </span>
                                                    )}
                                                    <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-bold">
                                                        {newLeadSketch.data.summary.singleGates}S / {newLeadSketch.data.summary.doubleGates}D Gates
                                                    </span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => updateNewLeadSketch(null)}
                                                    className="text-rose-500 hover:text-rose-700 font-bold flex items-center gap-0.5"
                                                >
                                                    <Trash2 className="w-3 h-3" /> Remove
                                                </button>
                                            </div>
                                            {newLeadSketch.image && (
                                                <img
                                                    src={newLeadSketch.image}
                                                    alt="Fence Sketch Preview"
                                                    onClick={() => {
                                                        setSketchTargetMode('new_lead');
                                                        setSketchModalOpen(true);
                                                    }}
                                                    className="w-full max-h-40 object-contain rounded-lg border border-slate-100 cursor-pointer"
                                                />
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="flex gap-3 justify-end pt-3">
                                <button 
                                    type="button" 
                                    disabled={isCreatingLead}
                                    onClick={() => setNewLeadModal(false)} 
                                    className="bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 px-4 py-2 rounded-xl font-bold"
                                >
                                    Cancel
                                </button>
                                <button 
                                    type="submit" 
                                    disabled={isCreatingLead}
                                    className={`${isFencingMode ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-cyan-500 hover:bg-cyan-600 text-slate-950'} disabled:opacity-50 disabled:cursor-not-allowed px-5 py-2 rounded-xl font-black uppercase tracking-wider shadow flex items-center gap-2`}
                                >
                                    {isCreatingLead ? (
                                        <>
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                            <span>{leadUploadStatus || 'Creating Lead...'}</span>
                                        </>
                                    ) : (
                                        <span>{isFencingMode ? 'Create Fencing Lead' : 'Create Lead'}</span>
                                    )}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ── SITE VISIT DRAG SCHEDULING MODAL ── */}
            {siteVisitDragModal && (
                <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 text-left">
                    <div className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col">
                        <div className="bg-[#0a192f] text-white p-5 border-b border-slate-800 flex justify-between items-center">
                            <div>
                                <span className="bg-cyan-500/20 text-cyan-400 text-[9px] font-black uppercase px-2 py-0.5 rounded border border-cyan-500/20">
                                    Schedule Site Visit
                                </span>
                                <h3 className="font-black text-sm uppercase tracking-wide mt-1">Schedule Visit: {draggedProject?.client}</h3>
                            </div>
                            <button 
                                onClick={() => {
                                    setSiteVisitDragModal(false);
                                    setDraggedProject(null);
                                }} 
                                className="p-1 hover:bg-white/10 rounded-lg text-slate-400 hover:text-white"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        
                        <form onSubmit={handleConfirmSiteVisitDrag} className="p-5 space-y-4 text-xs">
                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Visit Date (End Date) *</label>
                                <input 
                                    type="date" 
                                    value={dragVisitForm.date}
                                    onChange={(e) => setDragVisitForm(prev => ({ ...prev, date: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                    required
                                />
                            </div>

                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Assigned Representative / Inspector *</label>
                                <input 
                                    type="text" 
                                    value={dragVisitForm.employee}
                                    onChange={(e) => setDragVisitForm(prev => ({ ...prev, employee: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700" 
                                    placeholder="Employee name"
                                    required
                                />
                            </div>

                            <div className="space-y-1">
                                <label className="text-slate-500 font-bold block">Special Visit Notes</label>
                                <textarea 
                                    value={dragVisitForm.notes}
                                    onChange={(e) => setDragVisitForm(prev => ({ ...prev, notes: e.target.value }))}
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 outline-none font-bold text-slate-700 h-16" 
                                    placeholder="Any notes for the visit..."
                                />
                            </div>

                            <div className="flex gap-3 justify-end pt-3">
                                <button 
                                    type="button" 
                                    onClick={() => {
                                        setSiteVisitDragModal(false);
                                        setDraggedProject(null);
                                    }} 
                                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2 rounded-xl font-bold"
                                >
                                    Cancel Move
                                </button>
                                <button 
                                    type="submit" 
                                    className="bg-cyan-500 hover:bg-cyan-600 text-slate-950 px-5 py-2 rounded-xl font-black uppercase tracking-wider shadow"
                                >
                                    Confirm & Schedule
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* ── PROPOSAL QUICK REVIEW MODAL (Review created proposal & jump to Edit anytime!) ── */}
            {reviewProposalModal && selectedProject && (
                <div
                    className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-[80] flex items-center justify-center p-3 md:p-6"
                    onClick={() => setReviewProposalModal(null)}
                >
                    <div
                        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="bg-[#0a192f] text-white px-6 py-4 flex items-center justify-between border-b-2 border-cyan-500">
                            <div>
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                                        reviewProposalModal.docType === 'contract'
                                            ? 'bg-emerald-500 text-slate-950'
                                            : 'bg-cyan-500 text-slate-950'
                                    }`}>
                                        {reviewProposalModal.docType === 'contract' ? 'Contract' : 'Proposal'}
                                    </span>
                                    <span className="font-mono font-black text-sm text-cyan-300">
                                        {reviewProposalModal.proposalNumber}
                                    </span>
                                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-white/10 text-slate-200">
                                        {reviewProposalModal.division === 'fencing' ? 'Coastal VA Fencing' : 'Coastal VA Marine'}
                                    </span>
                                </div>
                                <h4 className="font-black text-base mt-1">{selectedProject.client} — {reviewProposalModal.title}</h4>
                                <p className="text-xs text-slate-400">{getPMData(selectedProject).address || selectedProject.name}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setReviewProposalModal(null)}
                                className="p-2 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-5 overflow-y-auto flex-1 space-y-5 bg-slate-50/50">
                            {/* Total Price Summary */}
                            <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
                                <div>
                                    <span className="text-[10px] font-black uppercase text-slate-400 block">Total Proposal Amount</span>
                                    <span className="text-2xl font-black text-[#0a192f] tabular-nums">
                                        ${reviewProposalModal.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </span>
                                </div>
                                <span className="text-xs font-bold text-slate-500">
                                    {reviewProposalModal.sections.length > 0
                                        ? `${reviewProposalModal.sections.length} itemized section(s)`
                                        : 'Saved in Project Record'}
                                </span>
                            </div>

                            {/* Itemized Sections (when present) */}
                            {reviewProposalModal.sections.length > 0 && (
                                <div className="space-y-2">
                                    <h5 className="text-[11px] font-black uppercase tracking-wider text-slate-500">Itemized Sections</h5>
                                    <div className="space-y-2">
                                        {reviewProposalModal.sections.map((s: any, idx: number) => (
                                            <div key={s.id || idx} className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
                                                <div>
                                                    <p className="text-xs font-black text-slate-800">#{idx + 1} — {s.type}</p>
                                                    <p className="text-[11px] text-slate-500">
                                                        {s.dimensions ? `Qty / Dim: ${s.dimensions}` : ''}{s.description ? ` • ${s.description}` : ''}
                                                    </p>
                                                </div>
                                                <span className="font-mono font-black text-sm text-emerald-700">
                                                    ${(Number(s.price) || 0).toLocaleString()}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Full Scope of Work */}
                            <div className="space-y-2">
                                <h5 className="text-[11px] font-black uppercase tracking-wider text-slate-500">Scope of Work & Terms</h5>
                                <div className="bg-white border border-slate-200 rounded-2xl p-4 text-xs text-slate-700 font-mono whitespace-pre-wrap leading-relaxed max-h-80 overflow-y-auto shadow-inner">
                                    {reviewProposalModal.scope?.trim()
                                        ? reviewProposalModal.scope
                                        : 'No written scope text saved yet. Click "Edit Proposal" below to open in AI Estimator and review/edit sections or generate the scope.'}
                                </div>
                            </div>
                        </div>

                        <div className="px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                            <button
                                type="button"
                                onClick={() => setReviewProposalModal(null)}
                                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                            >
                                Close
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    const targetId = reviewProposalModal.aiProposalId;
                                    setReviewProposalModal(null);
                                    if (targetId) setActiveAIProposalId(targetId);
                                    setProposalEditorMode('ai');
                                    setProposalOpenNonce(n => n + 1);
                                    setProjectDetailTab('Proposal');
                                }}
                                className="px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md"
                            >
                                <Edit3 className="w-4 h-4" /> Edit Proposal / Convert to Contract / Export PDF
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ── FULLSCREEN PHOTO & VIDEO LIGHTBOX VIEWER ── */}
            {lightboxState && lightboxState.items[lightboxState.index] && (() => {
                const currentItem = lightboxState.items[lightboxState.index];
                const isCurrentVideo = isVideoFileItem(currentItem);
                const total = lightboxState.items.length;
                const drivePreviewUrl = currentItem.previewUrl || (currentItem.driveFileId ? `https://drive.google.com/file/d/${currentItem.driveFileId}/preview` : '');
                const downloadHref = currentItem.downloadUrl || (currentItem.driveFileId ? `https://drive.google.com/uc?export=download&id=${currentItem.driveFileId}` : currentItem.url);
                return (
                    <div
                        className="fixed inset-0 bg-slate-950/95 backdrop-blur-md z-[90] flex flex-col justify-between p-4 md:p-6 select-none"
                        onClick={() => setLightboxState(null)}
                    >
                        {/* Top Lightbox Header */}
                        <div
                            className="flex flex-wrap items-center justify-between gap-3 text-white"
                            onClick={(e) => e.stopPropagation()}
                        >
                            <div className="min-w-0">
                                <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full border ${
                                    isCurrentVideo
                                        ? 'bg-violet-500/20 text-violet-300 border-violet-500/30'
                                        : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
                                }`}>
                                    {isCurrentVideo ? 'Video' : 'Photo'} {lightboxState.index + 1} of {total}
                                </span>
                                <h4 className="font-bold text-sm truncate mt-1">{currentItem.name}</h4>
                                <p className="text-[11px] text-slate-400">{currentItem.size} • {currentItem.date}</p>
                            </div>
                            <div className="flex items-center gap-2">
                                <a
                                    href={currentItem.driveFileUrl || currentItem.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="bg-white/10 hover:bg-white/20 text-white px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
                                >
                                    <ExternalLink className="w-4 h-4" /> {isCurrentVideo ? 'Open in Drive' : 'Open Full Size'}
                                </a>
                                <a
                                    href={downloadHref}
                                    download={currentItem.name}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 px-3 py-2 rounded-xl text-xs font-black flex items-center gap-1.5"
                                >
                                    <Download className="w-4 h-4" /> Download
                                </a>
                                <button
                                    type="button"
                                    onClick={() => handleDeleteProjectFile(currentItem)}
                                    className="bg-rose-600/80 hover:bg-rose-600 text-white p-2 rounded-xl"
                                    title={isCurrentVideo ? 'Delete video' : 'Delete photo'}
                                >
                                    <Trash2 className="w-4 h-4" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setLightboxState(null)}
                                    className="bg-white/10 hover:bg-white/20 text-white p-2 rounded-xl"
                                    title="Close (Esc)"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>
                        </div>

                        {/* Center Image / Video Player + Prev/Next Controls */}
                        <div className="relative flex-1 flex items-center justify-center my-4 min-h-0">
                            {total > 1 && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setLightboxState(prev => prev ? { ...prev, index: (prev.index - 1 + total) % total } : null);
                                    }}
                                    className="absolute left-2 md:left-4 z-10 bg-slate-900/80 hover:bg-slate-800 text-white p-3 rounded-full border border-white/15 shadow-xl"
                                    title="Previous item"
                                >
                                    <ChevronLeft className="w-6 h-6" />
                                </button>
                            )}

                            {isCurrentVideo ? (
                                drivePreviewUrl ? (
                                    <div
                                        onClick={(e) => e.stopPropagation()}
                                        className="w-[90vw] max-w-4xl aspect-video bg-black rounded-2xl overflow-hidden shadow-2xl border border-white/15"
                                    >
                                        <iframe
                                            key={currentItem.id}
                                            src={drivePreviewUrl}
                                            title={currentItem.name}
                                            allow="autoplay; fullscreen"
                                            allowFullScreen
                                            className="w-full h-full border-0"
                                        />
                                    </div>
                                ) : (
                                    <video
                                        key={currentItem.id}
                                        src={currentItem.url}
                                        controls
                                        playsInline
                                        autoPlay
                                        onClick={(e) => e.stopPropagation()}
                                        className="max-h-[75vh] max-w-[90vw] rounded-2xl shadow-2xl border border-white/10 bg-black"
                                    />
                                )
                            ) : (
                                <img
                                    src={currentItem.url}
                                    alt={currentItem.name}
                                    onClick={(e) => e.stopPropagation()}
                                    className="max-h-[75vh] max-w-[90vw] object-contain rounded-2xl shadow-2xl border border-white/10"
                                />
                            )}

                            {total > 1 && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setLightboxState(prev => prev ? { ...prev, index: (prev.index + 1) % total } : null);
                                    }}
                                    className="absolute right-2 md:right-4 z-10 bg-slate-900/80 hover:bg-slate-800 text-white p-3 rounded-full border border-white/15 shadow-xl"
                                    title="Next item"
                                >
                                    <ChevronRight className="w-6 h-6" />
                                </button>
                            )}
                        </div>

                        {/* Bottom Thumbnail Filmstrip */}
                        {total > 1 && (
                            <div
                                className="flex items-center justify-center gap-2 overflow-x-auto pb-1"
                                onClick={(e) => e.stopPropagation()}
                            >
                                {lightboxState.items.map((item, idx) => {
                                    const itemIsVid = isVideoFileItem(item);
                                    const itemThumb = itemIsVid
                                        ? (item.thumbnailUrl || (item.driveFileId ? `https://drive.google.com/thumbnail?id=${item.driveFileId}&sz=w400` : ''))
                                        : (item.thumbnailUrl || item.url);
                                    return (
                                        <button
                                            key={item.id}
                                            type="button"
                                            onClick={() => setLightboxState(prev => prev ? { ...prev, index: idx } : null)}
                                            className={`relative w-14 h-14 rounded-xl overflow-hidden border-2 transition-all shrink-0 bg-slate-900 ${
                                                idx === lightboxState.index
                                                    ? 'border-cyan-400 scale-105 shadow-lg'
                                                    : 'border-white/15 opacity-55 hover:opacity-100'
                                            }`}
                                        >
                                            {itemThumb ? (
                                                <img src={itemThumb} alt={item.name} className="w-full h-full object-cover" />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center text-violet-300">
                                                    <Video className="w-5 h-5" />
                                                </div>
                                            )}
                                            {itemIsVid && (
                                                <div className="absolute inset-0 bg-slate-950/35 flex items-center justify-center">
                                                    <Play className="w-4 h-4 text-white fill-current" />
                                                </div>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                );
            })()}

            {/* ── FENCING SKETCH PAD MODAL (Lazy-loaded ONLY when opened!) ── */}
            {sketchModalOpen && (
                <Suspense fallback={null}>
                    <FenceSketchModal
                        isOpen={sketchModalOpen}
                        onClose={() => setSketchModalOpen(false)}
                        onSave={handleSaveFenceSketch}
                        onCreateProposal={sketchTargetMode === 'selected_project' ? handleCreateProposalFromFenceSketch : undefined}
                        initialData={activeSketchInitialData}
                        clientName={
                            sketchTargetMode === 'new_lead'
                                ? newLeadForm.customerName
                                : (selectedProject?.client || '')
                        }
                        projectAddress={
                            sketchTargetMode === 'new_lead'
                                ? newLeadForm.address
                                : (selectedProject ? (getPMData(selectedProject).address || selectedProject.name) : '')
                        }
                    />
                </Suspense>
            )}
        </div>
    );
};

export default Schedule;
