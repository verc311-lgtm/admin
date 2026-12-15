import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
    X, MousePointer2, Minus, Square, DoorOpen, Columns2, Type, Pencil,
    Trash2, Undo2, Redo2, Grid, Download, FileText, Save, RotateCw,
    FlipHorizontal, Eraser, Compass, ShieldCheck, Check, Plus,
    ZoomIn, ZoomOut, Maximize2, Magnet, Scissors, Hammer, RefreshCw,
    PenLine, SlidersHorizontal, Hand, Link2, Copy, ImagePlus, Eye, EyeOff,
    Trees, Sparkles, Lock, DollarSign, Package, Ruler
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
    FenceHeight,
    FenceRates,
    DEFAULT_FENCE_RATES,
    loadLiveFenceRates,
    saveLiveFenceRates,
    calculateFenceTakeoff
} from '../utils/fencePricing';

export type FenceStyle = 'wood' | 'vinyl' | 'chainlink' | 'aluminum' | 'custom' | 'demo';
export type FenceWorkMode = 'new' | 'demo' | 'demo_and_build';

export interface FenceLineElement {
    id: string;
    kind: 'fence';
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    style: FenceStyle;
    workMode?: FenceWorkMode;
    heightFt?: FenceHeight;
    lengthFt: string;
    label?: string;
    labelOffsetX?: number;
    labelOffsetY?: number;
}

export type BoxPreset = 'house' | 'garage' | 'shed' | 'deck' | 'pool' | 'driveway' | 'custom';

export interface BoxElement {
    id: string;
    kind: 'box';
    x: number;
    y: number;
    width: number;
    height: number;
    label: string;
    preset: BoxPreset;
    fillColor: string;
    strokeColor: string;
}

export interface GateElement {
    id: string;
    kind: 'gate';
    x: number;
    y: number;
    gateType: 'single' | 'double';
    widthFt: string;
    rotation: number;
    flip: boolean;
    labelOffsetX?: number;
    labelOffsetY?: number;
}

export interface TextElement {
    id: string;
    kind: 'text';
    x: number;
    y: number;
    text: string;
    color: string;
    fontSize: number;
    hasBadge: boolean;
}

export interface FreehandElement {
    id: string;
    kind: 'freehand';
    points: { x: number; y: number }[];
    color: string;
    strokeWidth: number;
}

export type StampType = 'tree' | 'ac' | 'utility' | 'street' | 'slope' | 'propline';

export interface StampElement {
    id: string;
    kind: 'stamp';
    stampType: StampType;
    x: number;
    y: number;
    rotation: number;
    scale: number;
    label?: string;
}

export type SketchElement =
    | FenceLineElement
    | BoxElement
    | GateElement
    | TextElement
    | FreehandElement
    | StampElement;

export interface SketchBackgroundImage {
    dataUrl: string;
    opacity: number;
    scale: number;
}

export type ScaleOption = 10 | 20 | 25 | 50 | 100;

export interface FenceSketchData {
    elements: SketchElement[];
    notes?: string;
    backgroundImage?: SketchBackgroundImage | null;
    scaleFtPerSquare?: ScaleOption;
    updatedAt: string;
    summary: {
        totalLF: number;
        newBuildLF?: number;
        demoOnlyLF?: number;
        demoAndBuildLF?: number;
        totalDemoLF?: number;
        singleGates: number;
        doubleGates: number;
        fenceSegments: number;
    };
}

interface FenceSketchModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (sketchData: FenceSketchData, previewDataUrl: string) => Promise<void> | void;
    onCreateProposal?: (sketchData: FenceSketchData, previewDataUrl: string, rates: FenceRates) => Promise<void> | void;
    initialData?: FenceSketchData | null;
    clientName?: string;
    projectAddress?: string;
}

type ToolType = 'select' | 'pan' | 'fence' | 'box' | 'gate_single' | 'gate_double' | 'stamp' | 'text' | 'freehand';

const CANVAS_W = 1280;
const CANVAS_H = 800;
const GRID_SIZE = 20;
const NODE_SNAP_RADIUS = 18;

export const resolveWorkMode = (el: FenceLineElement): FenceWorkMode => {
    if (el.workMode) return el.workMode;
    return el.style === 'demo' ? 'demo' : 'new';
};

const MATERIAL_STYLES: Record<Exclude<FenceStyle, 'demo'>, { name: string; short: string; color: string; strokeWidth: number; dash?: string }> = {
    wood: { name: 'Wood', short: 'Wood', color: '#b45309', strokeWidth: 5 },
    vinyl: { name: 'Vinyl', short: 'Vinyl', color: '#0284c7', strokeWidth: 5 },
    chainlink: { name: 'Chain Link', short: 'Chain', color: '#475569', strokeWidth: 4, dash: '8 4' },
    aluminum: { name: 'Aluminum', short: 'Alum', color: '#0f172a', strokeWidth: 4.5 },
    custom: { name: 'Custom Fence', short: 'Custom', color: '#0d9488', strokeWidth: 5 }
};

const WORK_MODE_META: Record<FenceWorkMode, { label: string; short: string; color: string }> = {
    new: { label: 'New Build', short: 'New', color: '#059669' },
    demo: { label: 'Demo Only', short: 'Demo', color: '#dc2626' },
    demo_and_build: { label: 'Demo + Build', short: 'Demo+Build', color: '#9333ea' }
};

const BOX_PRESETS: Record<BoxPreset, { label: string; fill: string; stroke: string; defW: number; defH: number }> = {
    house: { label: 'HOUSE', fill: '#e2e8f0', stroke: '#1e293b', defW: 230, defH: 145 },
    garage: { label: 'GARAGE', fill: '#f1f5f9', stroke: '#334155', defW: 135, defH: 95 },
    shed: { label: 'SHED', fill: '#fef3c7', stroke: '#92400e', defW: 85, defH: 65 },
    deck: { label: 'DECK / PATIO', fill: '#ffedd5', stroke: '#c2410c', defW: 145, defH: 75 },
    pool: { label: 'POOL', fill: '#cffafe', stroke: '#0891b2', defW: 155, defH: 85 },
    driveway: { label: 'DRIVEWAY', fill: '#e5e7eb', stroke: '#64748b', defW: 115, defH: 155 },
    custom: { label: 'AREA', fill: '#f8fafc', stroke: '#0f766e', defW: 120, defH: 90 }
};

const STAMP_PRESETS: Record<StampType, { name: string; defaultLabel: string; color: string }> = {
    tree: { name: 'Tree / Bush', defaultLabel: 'TREE', color: '#15803d' },
    street: { name: 'Street / Front', defaultLabel: 'STREET', color: '#334155' },
    ac: { name: 'A/C Unit', defaultLabel: 'A/C', color: '#0369a1' },
    utility: { name: 'Utility / Meter', defaultLabel: 'UTILITY', color: '#d97706' },
    slope: { name: 'Slope Arrow', defaultLabel: 'SLOPE', color: '#be123c' },
    propline: { name: 'Property Line', defaultLabel: 'PROP. LINE', color: '#2563eb' }
};

const TEXT_COLORS = [
    { name: 'Dark', value: '#0f172a' },
    { name: 'Emerald', value: '#059669' },
    { name: 'Purple (Demo+Build)', value: '#9333ea' },
    { name: 'Red (Demo)', value: '#dc2626' },
    { name: 'Blue', value: '#0284c7' },
    { name: 'Amber', value: '#b45309' }
];

const SCALE_PRESETS: Record<ScaleOption, {
    label: string;
    name: string;
    pxPerFt: number;
    gridFt: number;
    squareFt: number;
    sheetW: number;
    sheetH: number;
    desc: string;
    quickFootages: string[];
}> = {
    10: {
        label: "1:10'",
        name: 'Detail (Small Yard)',
        pxPerFt: 10,
        gridFt: 2,
        squareFt: 10,
        sheetW: 128,
        sheetH: 80,
        desc: "Up to 125' • 8ft super clear",
        quickFootages: ['8', '16', '24', '32', '40', '50', '75', '100']
    },
    20: {
        label: "1:20'",
        name: 'Medium Lot',
        pxPerFt: 5,
        gridFt: 4,
        squareFt: 20,
        sheetW: 256,
        sheetH: 160,
        desc: "Up to 250' • Standard residential",
        quickFootages: ['16', '25', '40', '50', '75', '100', '150', '200']
    },
    25: {
        label: "1:25'",
        name: 'Large Lot',
        pxPerFt: 4,
        gridFt: 5,
        squareFt: 25,
        sheetW: 320,
        sheetH: 200,
        desc: "Up to 320' • 1 Grid = 5 FT",
        quickFootages: ['25', '50', '75', '100', '150', '200', '250', '300']
    },
    50: {
        label: "1:50'",
        name: 'Estate / Acreage',
        pxPerFt: 2,
        gridFt: 10,
        squareFt: 50,
        sheetW: 640,
        sheetH: 400,
        desc: "Up to 640' • 1 Grid = 10 FT",
        quickFootages: ['50', '100', '150', '200', '300', '400', '500', '600']
    },
    100: {
        label: "1:100'",
        name: 'Ranch / Commercial',
        pxPerFt: 1,
        gridFt: 20,
        squareFt: 100,
        sheetW: 1280,
        sheetH: 800,
        desc: "Up to 1,280' • Huge perimeters",
        quickFootages: ['100', '200', '300', '400', '500', '750', '1000', '1200']
    }
};

const SCALE_ORDER: ScaleOption[] = [10, 20, 25, 50, 100];

const uid = () => Math.random().toString(36).substring(2, 10);

// Smooth quadratic Bezier SVG path for natural Apple Pencil ink strokes
const pointsToSmoothPath = (pts: { x: number; y: number }[]) => {
    if (pts.length < 2) return '';
    if (pts.length === 2) return `M ${pts[0].x} ${pts[0].y} L ${pts[1].x} ${pts[1].y}`;
    let d = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 1; i < pts.length - 1; i++) {
        const midX = (pts[i].x + pts[i + 1].x) / 2;
        const midY = (pts[i].y + pts[i + 1].y) / 2;
        d += ` Q ${pts[i].x} ${pts[i].y}, ${midX} ${midY}`;
    }
    const last = pts[pts.length - 1];
    d += ` L ${last.x} ${last.y}`;
    return d;
};

export const computeSketchSummary = (elements: SketchElement[]) => {
    let newBuildLF = 0;
    let demoOnlyLF = 0;
    let demoAndBuildLF = 0;
    let singleGates = 0;
    let doubleGates = 0;
    let fenceSegments = 0;

    elements.forEach(el => {
        if (el.kind === 'fence') {
            fenceSegments++;
            const val = parseFloat(el.lengthFt);
            if (!isNaN(val) && val > 0) {
                const mode = resolveWorkMode(el);
                if (mode === 'demo') demoOnlyLF += val;
                else if (mode === 'demo_and_build') demoAndBuildLF += val;
                else newBuildLF += val;
            }
        } else if (el.kind === 'gate') {
            if (el.gateType === 'single') singleGates++;
            else doubleGates++;
        }
    });

    const round1 = (n: number) => Math.round(n * 10) / 10;
    const totalNewBuild = round1(newBuildLF + demoAndBuildLF);
    const totalDemo = round1(demoOnlyLF + demoAndBuildLF);

    return {
        totalLF: totalNewBuild > 0 ? totalNewBuild : totalDemo,
        newBuildLF: round1(newBuildLF),
        demoOnlyLF: round1(demoOnlyLF),
        demoAndBuildLF: round1(demoAndBuildLF),
        totalDemoLF: totalDemo,
        singleGates,
        doubleGates,
        fenceSegments
    };
};

const FenceSketchModal: React.FC<FenceSketchModalProps> = ({
    isOpen,
    onClose,
    onSave,
    onCreateProposal,
    initialData,
    clientName,
    projectAddress
}) => {
    const svgRef = useRef<SVGSVGElement | null>(null);
    const bgFileInputRef = useRef<HTMLInputElement | null>(null);
    const lengthInputRef = useRef<HTMLInputElement | null>(null);
    const textInputRef = useRef<HTMLInputElement | null>(null);

    const [elements, setElements] = useState<SketchElement[]>(initialData?.elements || []);
    const [historyState, setHistoryState] = useState<{ stack: SketchElement[][]; index: number }>({
        stack: [initialData?.elements || []],
        index: 0
    });
    const historyIndex = historyState.index;
    const historyLength = historyState.stack.length;

    const [sketchNotes, setSketchNotes] = useState(initialData?.notes || '');
    const [bgImage, setBgImage] = useState<SketchBackgroundImage | null>(initialData?.backgroundImage || null);
    const [showBgControls, setShowBgControls] = useState(false);
    const [isSaving, setIsSaving] = useState(false);

    // Drawing Tools
    const [activeTool, setActiveTool] = useState<ToolType>('fence');
    const [activeWorkMode, setActiveWorkMode] = useState<FenceWorkMode>('new');
    const [activeMaterial, setActiveMaterial] = useState<Exclude<FenceStyle, 'demo'>>('wood');
    const [activeHeight, setActiveHeight] = useState<FenceHeight>('6ft');
    const [activeBoxPreset, setActiveBoxPreset] = useState<BoxPreset>('house');
    const [activeStampType, setActiveStampType] = useState<StampType>('tree');
    const [activeTextColor, setActiveTextColor] = useState<string>('#0f172a');

    // Connected Live Pricing (Synced with AI Estimator catalog in Supabase)
    const [fenceRates, setFenceRates] = useState<FenceRates>(DEFAULT_FENCE_RATES);
    const [draftRates, setDraftRates] = useState<FenceRates>(DEFAULT_FENCE_RATES);
    const [showPricingModal, setShowPricingModal] = useState(false);
    const [showTakeoffModal, setShowTakeoffModal] = useState(false);
    const [isSavingRates, setIsSavingRates] = useState(false);
    const [ratesSaveMsg, setRatesSaveMsg] = useState<string | null>(null);

    // Precision & Apple Pencil Controls
    // Multi-Scale Architectural Selector: 1:10' (128'), 1:20' (256'), 1:25' (320'), 1:50' (640'), 1:100' (1,280')
    const [scaleFtPerSquare, setScaleFtPerSquare] = useState<ScaleOption>(initialData?.scaleFtPerSquare || 10);
    const [showScaleMenu, setShowScaleMenu] = useState(false);
    const activeScaleCfg = SCALE_PRESETS[scaleFtPerSquare] || SCALE_PRESETS[10];
    const pxPerFt = activeScaleCfg.pxPerFt;
    const [snapToGrid, setSnapToGrid] = useState(true);
    const [orthoSnap, setOrthoSnap] = useState(true);
    const [chainDraw, setChainDraw] = useState(false);
    const [applePencilOnly, setApplePencilOnly] = useState(false);
    const [pencilDetected, setPencilDetected] = useState(false);
    const [showGrid, setShowGrid] = useState(true);
    const [presentationMode, setPresentationMode] = useState(false);

    // Live CAD Reticle & Hover Feedback (Apple Pencil Hover + Mouse)
    const [hoverPoint, setHoverPoint] = useState<{ x: number; y: number; snappedNode: boolean } | null>(null);
    const [snapIndicator, setSnapIndicator] = useState<{ x: number; y: number } | null>(null);
    const [lastChainPoint, setLastChainPoint] = useState<{ x: number; y: number } | null>(null);

    // Viewport Zoom & Pan (tracks ONLY touch fingers so Apple Pencil is never interrupted by palm/stale pointers)
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const activeTouchPointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
    const pinchStartRef = useRef<{ dist: number; zoom: number; midX: number; midY: number; panX: number; panY: number } | null>(null);

    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [draftElement, setDraftElement] = useState<SketchElement | null>(null);

    const [dragState, setDragState] = useState<{
        mode: 'move' | 'endpoint1' | 'endpoint2' | 'resize' | 'drag_label' | 'draw_fence' | 'draw_box' | 'draw_freehand' | 'pan';
        pointerId: number;
        pointerType: string;
        elementId?: string;
        startX: number;
        startY: number;
        startClientX?: number;
        startClientY?: number;
        origPan?: { x: number; y: number };
        origElement?: SketchElement;
        origLabelPos?: { x: number; y: number };
    } | null>(null);

    // Lock body scroll on iPad Safari & prevent stale touch pointer leaks
    useEffect(() => {
        if (!isOpen) return;
        const prevOverflow = document.body.style.overflow;
        const prevTouch = document.body.style.touchAction;
        document.body.style.overflow = 'hidden';
        document.body.style.touchAction = 'none';

        const cleanupTouch = (ev: PointerEvent) => {
            if (activeTouchPointersRef.current.has(ev.pointerId)) {
                activeTouchPointersRef.current.delete(ev.pointerId);
                if (activeTouchPointersRef.current.size < 2) {
                    pinchStartRef.current = null;
                }
            }
        };
        window.addEventListener('pointerup', cleanupTouch, true);
        window.addEventListener('pointercancel', cleanupTouch, true);

        return () => {
            document.body.style.overflow = prevOverflow;
            document.body.style.touchAction = prevTouch;
            window.removeEventListener('pointerup', cleanupTouch, true);
            window.removeEventListener('pointercancel', cleanupTouch, true);
            activeTouchPointersRef.current.clear();
            pinchStartRef.current = null;
        };
    }, [isOpen]);

    // CRITICAL FIX: Hydrate initialData ONLY ONCE when modal transitions closed -> open!
    // Never overwrite active drawing when background Supabase polling re-renders parent every 10s!
    const wasOpenRef = useRef(false);
    useEffect(() => {
        if (isOpen && !wasOpenRef.current) {
            wasOpenRef.current = true;
            const initEls = initialData?.elements ? JSON.parse(JSON.stringify(initialData.elements)) : [];
            setElements(initEls);
            setHistoryState({ stack: [initEls], index: 0 });
            setSketchNotes(initialData?.notes || '');
            setBgImage(initialData?.backgroundImage || null);
            setScaleFtPerSquare(initialData?.scaleFtPerSquare && SCALE_PRESETS[initialData.scaleFtPerSquare] ? initialData.scaleFtPerSquare : 10);
            setShowScaleMenu(false);
            setSelectedId(null);
            setDraftElement(null);
            setDragState(null);
            setZoom(1);
            setPan({ x: 0, y: 0 });
            setLastChainPoint(null);
            setPresentationMode(false);
            setShowBgControls(false);
            setShowPricingModal(false);
            setShowTakeoffModal(false);
            setRatesSaveMsg(null);
            setIsSaving(false);
            activeTouchPointersRef.current.clear();
            pinchStartRef.current = null;

            // Load latest live prices from Supabase (connected to AI Estimator catalog)
            loadLiveFenceRates().then(liveRates => {
                setFenceRates(liveRates);
                setDraftRates(liveRates);
            });
        } else if (!isOpen && wasOpenRef.current) {
            wasOpenRef.current = false;
        }
    }, [isOpen, initialData]);

    // Atomic Undo/Redo history stack (never loses strokes or drifts out of sync)
    const pushHistory = useCallback((nextElements: SketchElement[]) => {
        const cloned = JSON.parse(JSON.stringify(nextElements)) as SketchElement[];
        setElements(cloned);
        setHistoryState(prev => {
            const sliced = prev.stack.slice(0, prev.index + 1);
            return {
                stack: [...sliced, cloned],
                index: sliced.length
            };
        });
    }, []);

    const handleUndo = useCallback(() => {
        setHistoryState(prev => {
            if (prev.index <= 0) return prev;
            const nextIdx = prev.index - 1;
            setElements(prev.stack[nextIdx]);
            setSelectedId(null);
            setLastChainPoint(null);
            return { ...prev, index: nextIdx };
        });
    }, []);

    const handleRedo = useCallback(() => {
        setHistoryState(prev => {
            if (prev.index >= prev.stack.length - 1) return prev;
            const nextIdx = prev.index + 1;
            setElements(prev.stack[nextIdx]);
            setSelectedId(null);
            return { ...prev, index: nextIdx };
        });
    }, []);

    const selectedElement = useMemo(
        () => elements.find(e => e.id === selectedId) || null,
        [elements, selectedId]
    );

    const summary = useMemo(() => computeSketchSummary(elements), [elements]);
    const takeoff = useMemo(() => calculateFenceTakeoff(elements, fenceRates), [elements, fenceRates]);

    const handleSavePricing = async () => {
        setIsSavingRates(true);
        setRatesSaveMsg(null);
        const res = await saveLiveFenceRates(draftRates);
        setFenceRates({ ...draftRates });
        setIsSavingRates(false);
        if (res.success) {
            setRatesSaveMsg('Prices saved & synced with AI Estimator!');
            setTimeout(() => {
                setShowPricingModal(false);
                setRatesSaveMsg(null);
            }, 900);
        } else {
            setRatesSaveMsg(`Saved locally (Cloud sync note: ${res.error || 'offline'})`);
        }
    };

    // Keyboard shortcuts
    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            const tag = (e.target as HTMLElement)?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

            if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
                e.preventDefault();
                pushHistory(elements.filter(el => el.id !== selectedId));
                setSelectedId(null);
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
                e.preventDefault();
                if (e.shiftKey) handleRedo();
                else handleUndo();
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
                e.preventDefault();
                handleRedo();
            } else if (e.key === 'Escape') {
                setSelectedId(null);
                setDraftElement(null);
                setDragState(null);
                setLastChainPoint(null);
                setPresentationMode(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, selectedId, elements, pushHistory, handleUndo, handleRedo]);

    if (!isOpen) return null;

    // Exact SVG Coordinate Mapping via ScreenCTM
    const clientToSvg = (clientX: number, clientY: number): { x: number; y: number } => {
        const svg = svgRef.current;
        if (!svg) return { x: 0, y: 0 };
        const ctm = svg.getScreenCTM();
        if (ctm) {
            const pt = svg.createSVGPoint();
            pt.x = clientX;
            pt.y = clientY;
            const local = pt.matrixTransform(ctm.inverse());
            return {
                x: Math.max(0, Math.min(CANVAS_W, local.x)),
                y: Math.max(0, Math.min(CANVAS_H, local.y))
            };
        }
        const rect = svg.getBoundingClientRect();
        return {
            x: Math.max(0, Math.min(CANVAS_W, ((clientX - rect.left) / rect.width) * CANVAS_W)),
            y: Math.max(0, Math.min(CANVAS_H, ((clientY - rect.top) / rect.height) * CANVAS_H))
        };
    };

    const snapPoint = (raw: { x: number; y: number }, allowSnap = true, excludeId?: string): { x: number; y: number; snappedNode: boolean } => {
        if (!allowSnap) return { ...raw, snappedNode: false };

        const radius = NODE_SNAP_RADIUS / Math.max(0.75, zoom);
        let bestNode: { x: number; y: number } | null = null;
        let bestDist = radius;

        elements.forEach(el => {
            if (el.id === excludeId) return;
            const pts = el.kind === 'fence'
                ? [{ x: el.x1, y: el.y1 }, { x: el.x2, y: el.y2 }]
                : el.kind === 'box'
                    ? [
                        { x: el.x, y: el.y },
                        { x: el.x + el.width, y: el.y },
                        { x: el.x, y: el.y + el.height },
                        { x: el.x + el.width, y: el.y + el.height }
                    ]
                    : [];
            pts.forEach(p => {
                const d = Math.hypot(raw.x - p.x, raw.y - p.y);
                if (d < bestDist) {
                    bestDist = d;
                    bestNode = p;
                }
            });
        });

        if (bestNode) {
            return { x: (bestNode as { x: number; y: number }).x, y: (bestNode as { x: number; y: number }).y, snappedNode: true };
        }

        if (snapToGrid) {
            const step = GRID_SIZE / 2;
            return {
                x: Math.round(raw.x / step) * step,
                y: Math.round(raw.y / step) * step,
                snappedNode: false
            };
        }

        return { ...raw, snappedNode: false };
    };

    const applyOrthoConstraint = (anchorX: number, anchorY: number, targetX: number, targetY: number, forceOrtho: boolean) => {
        if (!forceOrtho) return { x: targetX, y: targetY };
        const dx = targetX - anchorX;
        const dy = targetY - anchorY;
        const dist = Math.hypot(dx, dy);
        if (dist < 6) return { x: targetX, y: targetY };
        const angle = Math.atan2(dy, dx);
        const snapStep = Math.PI / 4; // 0°, 45°, 90°, 135°, 180°
        const nearest = Math.round(angle / snapStep) * snapStep;
        if (Math.abs(angle - nearest) < (17 * Math.PI) / 180) {
            return {
                x: Math.round(anchorX + Math.cos(nearest) * dist),
                y: Math.round(anchorY + Math.sin(nearest) * dist)
            };
        }
        return { x: targetX, y: targetY };
    };

    const updateElement = (id: string, updater: (el: SketchElement) => SketchElement, recordHistory = false) => {
        const next = elements.map(el => (el.id === id ? updater(el) : el));
        if (recordHistory) {
            pushHistory(next);
        } else {
            setElements(next);
        }
    };

    // Split selected fence segment cleanly at its midpoint
    const handleSplitFenceLine = (fence: FenceLineElement) => {
        const midX = Math.round((fence.x1 + fence.x2) / 2);
        const midY = Math.round((fence.y1 + fence.y2) / 2);
        const origLen = parseFloat(fence.lengthFt);
        const halfLen = !isNaN(origLen) && origLen > 0 ? String(Math.round((origLen / 2) * 10) / 10) : '';

        const seg1: FenceLineElement = { ...fence, x2: midX, y2: midY, lengthFt: halfLen };
        const seg2: FenceLineElement = { ...fence, id: uid(), x1: midX, y1: midY, lengthFt: halfLen };

        const idx = elements.findIndex(e => e.id === fence.id);
        const next = [...elements];
        next.splice(idx, 1, seg1, seg2);
        pushHistory(next);
        setSelectedId(seg2.id);
    };

    // Duplicate any selected element with slight offset
    const handleDuplicateElement = (el: SketchElement) => {
        const offset = 28;
        let copy: SketchElement;
        if (el.kind === 'fence') {
            copy = { ...el, id: uid(), x1: el.x1 + offset, y1: el.y1 + offset, x2: el.x2 + offset, y2: el.y2 + offset };
        } else if (el.kind === 'box') {
            copy = { ...el, id: uid(), x: el.x + offset, y: el.y + offset };
        } else if (el.kind === 'gate' || el.kind === 'text' || el.kind === 'stamp') {
            copy = { ...el, id: uid(), x: el.x + offset, y: el.y + offset };
        } else {
            copy = { ...el, id: uid(), points: el.points.map(p => ({ x: p.x + offset, y: p.y + offset })) };
        }
        pushHistory([...elements, copy]);
        setSelectedId(copy.id);
    };

    // Upload & compress aerial / satellite property photo underlay
    const handleBgImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                const maxW = 960;
                const scale = Math.min(1, maxW / img.width);
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                    const compressed = canvas.toDataURL('image/jpeg', 0.58);
                    setBgImage({ dataUrl: compressed, opacity: 0.42, scale: 1 });
                    setShowBgControls(true);
                }
            };
            img.src = reader.result as string;
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    };

    const handleResetView = () => {
        setZoom(1);
        setPan({ x: 0, y: 0 });
    };

    const handleZoomBy = (delta: number) => {
        setZoom(prev => Math.max(0.6, Math.min(3.5, Math.round((prev + delta) * 100) / 100)));
    };

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
        if (Math.abs(e.deltaY) > 0) {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 0.14 : -0.14;
            setZoom(prev => Math.max(0.6, Math.min(3.5, Math.round((prev + factor) * 100) / 100)));
        }
    };

    const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
        if (presentationMode) return;

        // Auto-detect Apple Pencil hardware so user knows Stylus optimization is active!
        if (e.pointerType === 'pen' && !pencilDetected) {
            setPencilDetected(true);
        }

        // If Apple Pencil is actively drawing, ignore accidental palm/finger touches completely!
        if (dragState && dragState.pointerType === 'pen' && e.pointerType === 'touch') {
            return;
        }

        // Track ONLY touch fingers for 2-finger pinch-zoom (never mix pen or mouse into pinch tracker!)
        if (e.pointerType === 'touch') {
            activeTouchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

            // 2-Finger Pinch-to-Zoom & Pan on iPad Pro
            if (activeTouchPointersRef.current.size === 2) {
                const pts = Array.from(activeTouchPointersRef.current.values());
                const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
                pinchStartRef.current = {
                    dist: Math.max(10, dist),
                    zoom,
                    midX: (pts[0].x + pts[1].x) / 2,
                    midY: (pts[0].y + pts[1].y) / 2,
                    panX: pan.x,
                    panY: pan.y
                };
                setDraftElement(null);
                setDragState(null);
                setSnapIndicator(null);
                return;
            }
        }

        if (e.button !== 0 && e.pointerType === 'mouse') return;

        // Apple Pencil Only mode (Palm Rejection): finger touches pan the canvas instead of drawing!
        const isFingerPan = (applePencilOnly && e.pointerType === 'touch') || activeTool === 'pan';
        if (isFingerPan) {
            setDragState({
                mode: 'pan',
                pointerId: e.pointerId,
                pointerType: e.pointerType,
                startX: 0,
                startY: 0,
                startClientX: e.clientX,
                startClientY: e.clientY,
                origPan: { ...pan }
            });
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
            return;
        }

        const raw = clientToSvg(e.clientX, e.clientY);
        const snapped = snapPoint(raw, activeTool !== 'freehand');

        if (activeTool === 'select') {
            if (e.target === svgRef.current || (e.target as HTMLElement).dataset?.canvasBg === 'true') {
                setSelectedId(null);
            }
            return;
        }

        // Auto-close any open element inspector the moment the user starts drawing again (no need to press Done!)
        if (selectedId) {
            setSelectedId(null);
        }

        if (activeTool === 'fence') {
            const useChain = chainDraw && lastChainPoint && Math.hypot(snapped.x - lastChainPoint.x, snapped.y - lastChainPoint.y) > 25;
            const startPt = useChain ? lastChainPoint! : { x: snapped.x, y: snapped.y };
            const endPt = useChain
                ? applyOrthoConstraint(startPt.x, startPt.y, snapped.x, snapped.y, orthoSnap || e.shiftKey)
                : startPt;

            const distPx = Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y);
            const newFence: FenceLineElement = {
                id: uid(),
                kind: 'fence',
                x1: startPt.x,
                y1: startPt.y,
                x2: endPt.x,
                y2: endPt.y,
                style: activeWorkMode === 'demo' ? 'demo' : activeMaterial,
                workMode: activeWorkMode,
                heightFt: activeHeight,
                lengthFt: distPx >= pxPerFt ? String(Math.max(1, Math.round(distPx / pxPerFt))) : '',
                label: ''
            };
            setDraftElement(newFence);
            setDragState({ mode: 'draw_fence', pointerId: e.pointerId, pointerType: e.pointerType, startX: startPt.x, startY: startPt.y });
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
            return;
        }

        if (activeTool === 'box') {
            const preset = BOX_PRESETS[activeBoxPreset];
            const newBox: BoxElement = {
                id: uid(),
                kind: 'box',
                x: snapped.x,
                y: snapped.y,
                width: 0,
                height: 0,
                label: preset.label,
                preset: activeBoxPreset,
                fillColor: preset.fill,
                strokeColor: preset.stroke
            };
            setDraftElement(newBox);
            setDragState({ mode: 'draw_box', pointerId: e.pointerId, pointerType: e.pointerType, startX: snapped.x, startY: snapped.y });
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
            return;
        }

        if (activeTool === 'gate_single' || activeTool === 'gate_double') {
            const isDouble = activeTool === 'gate_double';
            let autoRot = 0;
            let bestDist = 30;
            elements.forEach(el => {
                if (el.kind !== 'fence') return;
                const dx = el.x2 - el.x1;
                const dy = el.y2 - el.y1;
                const l2 = dx * dx + dy * dy;
                if (l2 === 0) return;
                const t = Math.max(0, Math.min(1, ((snapped.x - el.x1) * dx + (snapped.y - el.y1) * dy) / l2));
                const projX = el.x1 + t * dx;
                const projY = el.y1 + t * dy;
                const d = Math.hypot(snapped.x - projX, snapped.y - projY);
                if (d < bestDist) {
                    bestDist = d;
                    autoRot = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
                }
            });

            const newGate: GateElement = {
                id: uid(),
                kind: 'gate',
                x: snapped.x,
                y: snapped.y,
                gateType: isDouble ? 'double' : 'single',
                widthFt: isDouble ? '10' : '4',
                rotation: ((autoRot % 360) + 360) % 360,
                flip: false
            };
            pushHistory([...elements, newGate]);
            return;
        }

        if (activeTool === 'stamp') {
            const preset = STAMP_PRESETS[activeStampType];
            const newStamp: StampElement = {
                id: uid(),
                kind: 'stamp',
                stampType: activeStampType,
                x: snapped.x,
                y: snapped.y,
                rotation: 0,
                scale: 1,
                label: preset.defaultLabel
            };
            pushHistory([...elements, newStamp]);
            return;
        }

        if (activeTool === 'text') {
            const newText: TextElement = {
                id: uid(),
                kind: 'text',
                x: snapped.x,
                y: snapped.y,
                text: 'Note / Value',
                color: activeTextColor,
                fontSize: 15,
                hasBadge: true
            };
            pushHistory([...elements, newText]);
            setSelectedId(newText.id);
            setActiveTool('select');
            setTimeout(() => {
                textInputRef.current?.focus();
                textInputRef.current?.select();
            }, 40);
            return;
        }

        if (activeTool === 'freehand') {
            const newPath: FreehandElement = {
                id: uid(),
                kind: 'freehand',
                points: [raw],
                color: activeTextColor,
                strokeWidth: e.pointerType === 'pen' && e.pressure > 0 ? Math.max(2, Math.min(5, e.pressure * 5)) : 2.8
            };
            setDraftElement(newPath);
            setDragState({ mode: 'draw_freehand', pointerId: e.pointerId, pointerType: e.pointerType, startX: raw.x, startY: raw.y });
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
        }
    };

    const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
        if (presentationMode) return;

        // Apple Pencil Hover & Mouse CAD Precision Reticle (when not actively dragging)
        if (!dragState && activeTouchPointersRef.current.size === 0 && (e.pointerType === 'pen' || e.pointerType === 'mouse')) {
            if (e.pointerType === 'pen' && !pencilDetected) setPencilDetected(true);
            if (activeTool === 'fence' || activeTool === 'box' || activeTool === 'gate_single' || activeTool === 'gate_double') {
                const rawHover = clientToSvg(e.clientX, e.clientY);
                const snp = snapPoint(rawHover, true);
                setHoverPoint(snp);
            } else if (hoverPoint) {
                setHoverPoint(null);
            }
        }

        if (e.pointerType === 'touch' && activeTouchPointersRef.current.has(e.pointerId)) {
            activeTouchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }

        // 2-Finger Pinch-Zoom & Pan
        if (activeTouchPointersRef.current.size === 2 && pinchStartRef.current) {
            const pts = Array.from(activeTouchPointersRef.current.values());
            const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
            const midX = (pts[0].x + pts[1].x) / 2;
            const midY = (pts[0].y + pts[1].y) / 2;

            const scaleRatio = dist / pinchStartRef.current.dist;
            const nextZoom = Math.max(0.6, Math.min(3.5, pinchStartRef.current.zoom * scaleRatio));
            setZoom(Math.round(nextZoom * 100) / 100);
            setPan({
                x: pinchStartRef.current.panX + (midX - pinchStartRef.current.midX),
                y: pinchStartRef.current.panY + (midY - pinchStartRef.current.midY)
            });
            return;
        }

        if (!dragState || dragState.pointerId !== e.pointerId) return;
        setHoverPoint(null);

        if (dragState.mode === 'pan' && dragState.origPan && dragState.startClientX !== undefined && dragState.startClientY !== undefined) {
            setPan({
                x: dragState.origPan.x + (e.clientX - dragState.startClientX),
                y: dragState.origPan.y + (e.clientY - dragState.startClientY)
            });
            return;
        }

        const raw = clientToSvg(e.clientX, e.clientY);

        if (dragState.mode === 'draw_fence' && draftElement && draftElement.kind === 'fence') {
            const snapped = snapPoint(raw, true);
            let finalX = snapped.x;
            let finalY = snapped.y;

            if (!snapped.snappedNode) {
                const constrained = applyOrthoConstraint(draftElement.x1, draftElement.y1, finalX, finalY, orthoSnap || e.shiftKey);
                finalX = constrained.x;
                finalY = constrained.y;
                setSnapIndicator(null);
            } else {
                setSnapIndicator({ x: finalX, y: finalY });
            }

            const distPx = Math.hypot(finalX - draftElement.x1, finalY - draftElement.y1);
            const estFt = Math.max(1, Math.round(distPx / pxPerFt));
            setDraftElement({
                ...draftElement,
                x2: finalX,
                y2: finalY,
                lengthFt: distPx >= pxPerFt ? String(estFt) : ''
            });
            return;
        }

        if (dragState.mode === 'draw_box' && draftElement && draftElement.kind === 'box') {
            const snapped = snapPoint(raw, true);
            setDraftElement({
                ...draftElement,
                x: Math.min(dragState.startX, snapped.x),
                y: Math.min(dragState.startY, snapped.y),
                width: Math.abs(snapped.x - dragState.startX),
                height: Math.abs(snapped.y - dragState.startY)
            });
            return;
        }

        if (dragState.mode === 'draw_freehand' && draftElement && draftElement.kind === 'freehand') {
            const last = draftElement.points[draftElement.points.length - 1];
            if (!last || Math.hypot(raw.x - last.x, raw.y - last.y) > 2.2) {
                setDraftElement({ ...draftElement, points: [...draftElement.points, raw] });
            }
            return;
        }

        if (dragState.mode === 'move' && dragState.elementId && dragState.origElement) {
            const snapped = snapPoint(raw, snapToGrid, dragState.elementId);
            const dx = snapped.x - dragState.startX;
            const dy = snapped.y - dragState.startY;
            const orig = dragState.origElement;
            updateElement(dragState.elementId, () => {
                if (orig.kind === 'fence') {
                    return { ...orig, x1: orig.x1 + dx, y1: orig.y1 + dy, x2: orig.x2 + dx, y2: orig.y2 + dy };
                }
                if (orig.kind === 'box' || orig.kind === 'gate' || orig.kind === 'text' || orig.kind === 'stamp') {
                    return { ...orig, x: orig.x + dx, y: orig.y + dy };
                }
                if (orig.kind === 'freehand') {
                    return { ...orig, points: orig.points.map(p => ({ x: p.x + dx, y: p.y + dy })) };
                }
                return orig;
            }, false);
            return;
        }

        if ((dragState.mode === 'endpoint1' || dragState.mode === 'endpoint2') && dragState.elementId && dragState.origElement?.kind === 'fence') {
            const orig = dragState.origElement;
            const snapped = snapPoint(raw, true, dragState.elementId);
            let nx = snapped.x;
            let ny = snapped.y;
            const anchorX = dragState.mode === 'endpoint1' ? orig.x2 : orig.x1;
            const anchorY = dragState.mode === 'endpoint1' ? orig.y2 : orig.y1;

            if (snapped.snappedNode) {
                setSnapIndicator({ x: nx, y: ny });
            } else {
                setSnapIndicator(null);
                const constrained = applyOrthoConstraint(anchorX, anchorY, nx, ny, orthoSnap || e.shiftKey);
                nx = constrained.x;
                ny = constrained.y;
            }

            updateElement(dragState.elementId, (el) => {
                if (el.kind !== 'fence') return el;
                const nextX1 = dragState.mode === 'endpoint1' ? nx : el.x1;
                const nextY1 = dragState.mode === 'endpoint1' ? ny : el.y1;
                const nextX2 = dragState.mode === 'endpoint2' ? nx : el.x2;
                const nextY2 = dragState.mode === 'endpoint2' ? ny : el.y2;
                const newDist = Math.hypot(nextX2 - nextX1, nextY2 - nextY1);
                const newFt = String(Math.max(1, Math.round(newDist / pxPerFt)));
                return { ...el, x1: nextX1, y1: nextY1, x2: nextX2, y2: nextY2, lengthFt: newFt };
            }, false);
            return;
        }

        if (dragState.mode === 'drag_label' && dragState.elementId && dragState.origElement && dragState.origLabelPos) {
            const dx = raw.x - dragState.startX;
            const dy = raw.y - dragState.startY;
            const nextX = Math.max(36, Math.min(CANVAS_W - 36, dragState.origLabelPos.x + dx));
            const nextY = Math.max(18, Math.min(CANVAS_H - 18, dragState.origLabelPos.y + dy));
            const orig = dragState.origElement;
            updateElement(dragState.elementId, (el) => {
                if (el.kind === 'fence' && orig.kind === 'fence') {
                    const midX = (orig.x1 + orig.x2) / 2;
                    const midY = (orig.y1 + orig.y2) / 2;
                    return { ...el, labelOffsetX: Math.round(nextX - midX), labelOffsetY: Math.round(nextY - midY) };
                }
                if (el.kind === 'gate' && orig.kind === 'gate') {
                    return { ...el, labelOffsetX: Math.round(nextX - orig.x), labelOffsetY: Math.round(nextY - orig.y) };
                }
                return el;
            }, false);
            return;
        }

        if (dragState.mode === 'resize' && dragState.elementId && dragState.origElement?.kind === 'box') {
            const orig = dragState.origElement;
            const snapped = snapPoint(raw, true, dragState.elementId);
            updateElement(dragState.elementId, (el) => {
                if (el.kind !== 'box') return el;
                return {
                    ...el,
                    width: Math.max(30, snapped.x - orig.x),
                    height: Math.max(30, snapped.y - orig.y)
                };
            }, false);
        }
    };

    const handleCanvasPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
        if (e.pointerType === 'touch') {
            activeTouchPointersRef.current.delete(e.pointerId);
            if (activeTouchPointersRef.current.size < 2) {
                pinchStartRef.current = null;
            }
        }

        setSnapIndicator(null);
        if (!dragState || dragState.pointerId !== e.pointerId) return;

        try {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
            }
        } catch {}

        if (dragState.mode === 'pan') {
            setDragState(null);
            return;
        }

        if (dragState.mode === 'draw_fence' && draftElement && draftElement.kind === 'fence') {
            const dist = Math.hypot(draftElement.x2 - draftElement.x1, draftElement.y2 - draftElement.y1);
            if (dist >= 12) {
                pushHistory([...elements, draftElement]);
                // Keep drawing continuous & automatic — do NOT lock into Done/Selected mode!
                if (chainDraw) {
                    setLastChainPoint({ x: draftElement.x2, y: draftElement.y2 });
                } else {
                    setLastChainPoint(null);
                }
            }
            setDraftElement(null);
            setDragState(null);
            return;
        }

        if (dragState.mode === 'draw_box' && draftElement && draftElement.kind === 'box') {
            let finalBox = draftElement;
            if (finalBox.width < 15 && finalBox.height < 15) {
                const preset = BOX_PRESETS[finalBox.preset];
                finalBox = {
                    ...finalBox,
                    x: Math.max(10, finalBox.x - preset.defW / 2),
                    y: Math.max(10, finalBox.y - preset.defH / 2),
                    width: preset.defW,
                    height: preset.defH
                };
            }
            pushHistory([...elements, finalBox]);
            setDraftElement(null);
            setDragState(null);
            return;
        }

        if (dragState.mode === 'draw_freehand' && draftElement && draftElement.kind === 'freehand') {
            if (draftElement.points.length > 2) {
                pushHistory([...elements, draftElement]);
            }
            setDraftElement(null);
            setDragState(null);
            return;
        }

        if (dragState.mode === 'move' || dragState.mode === 'endpoint1' || dragState.mode === 'endpoint2' || dragState.mode === 'resize' || dragState.mode === 'drag_label') {
            pushHistory(elements);
            setDragState(null);
        }
    };

    const startElementDrag = (
        e: React.PointerEvent,
        el: SketchElement,
        mode: 'move' | 'endpoint1' | 'endpoint2' | 'resize' = 'move',
        allowWhenDrawing = false
    ) => {
        if (presentationMode) return;
        if (activeTool !== 'select' && !allowWhenDrawing) return;
        if (applePencilOnly && e.pointerType === 'touch') return;
        e.stopPropagation();
        setSelectedId(el.id);
        const raw = clientToSvg(e.clientX, e.clientY);
        const snapped = snapPoint(raw, snapToGrid, el.id);
        setDragState({
            mode,
            pointerId: e.pointerId,
            pointerType: e.pointerType,
            elementId: el.id,
            startX: snapped.x,
            startY: snapped.y,
            origElement: JSON.parse(JSON.stringify(el))
        });
        if (svgRef.current) {
            try { svgRef.current.setPointerCapture(e.pointerId); } catch {}
        }
    };

    const startLabelDrag = (
        e: React.PointerEvent,
        el: FenceLineElement | GateElement,
        currentLabelX: number,
        currentLabelY: number
    ) => {
        if (presentationMode) return;
        if (applePencilOnly && e.pointerType === 'touch') return;
        e.stopPropagation();
        setSelectedId(el.id);
        const raw = clientToSvg(e.clientX, e.clientY);
        setDragState({
            mode: 'drag_label',
            pointerId: e.pointerId,
            pointerType: e.pointerType,
            elementId: el.id,
            startX: raw.x,
            startY: raw.y,
            origElement: JSON.parse(JSON.stringify(el)),
            origLabelPos: { x: currentLabelX, y: currentLabelY }
        });
        if (svgRef.current) {
            try { svgRef.current.setPointerCapture(e.pointerId); } catch {}
        }
    };

    const resetLabelPosition = (id: string) => {
        updateElement(id, (el) => {
            if (el.kind === 'fence' || el.kind === 'gate') {
                const copy = { ...el };
                delete copy.labelOffsetX;
                delete copy.labelOffsetY;
                return copy;
            }
            return el;
        }, true);
    };

    const exportCanvasToPng = async (compactJpeg = false): Promise<string> => {
        return new Promise((resolve) => {
            const svgEl = svgRef.current;
            if (!svgEl) {
                resolve('');
                return;
            }
            const outW = compactJpeg ? 900 : CANVAS_W;
            const outH = compactJpeg ? Math.round((CANVAS_H / CANVAS_W) * 900) : CANVAS_H;

            const clone = svgEl.cloneNode(true) as SVGSVGElement;
            clone.querySelectorAll('[data-selection-ui="true"]').forEach(n => n.remove());
            clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
            clone.setAttribute('width', String(outW));
            clone.setAttribute('height', String(outH));
            clone.style.transform = '';

            const svgStr = new XMLSerializer().serializeToString(clone);
            const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(svgBlob);

            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = outW;
                canvas.height = outH;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, outW, outH);
                    ctx.drawImage(img, 0, 0, outW, outH);
                    URL.revokeObjectURL(url);
                    resolve(compactJpeg ? canvas.toDataURL('image/jpeg', 0.72) : canvas.toDataURL('image/png'));
                } else {
                    URL.revokeObjectURL(url);
                    resolve('');
                }
            };
            img.onerror = () => {
                URL.revokeObjectURL(url);
                resolve('');
            };
            img.src = url;
        });
    };

    const handleSaveSketch = async () => {
        if (isSaving) return;
        setIsSaving(true);
        const prevSelected = selectedId;
        setSelectedId(null);
        setHoverPoint(null);
        setTimeout(async () => {
            try {
                // Save compact JPEG preview (~35 KB instead of ~600 KB PNG) so Supabase loads super fast!
                const previewUrl = await exportCanvasToPng(true);
                const payload: FenceSketchData = {
                    elements,
                    notes: sketchNotes,
                    backgroundImage: bgImage,
                    scaleFtPerSquare,
                    updatedAt: new Date().toISOString(),
                    summary: computeSketchSummary(elements)
                };
                await onSave(payload, previewUrl);
            } catch (err) {
                console.error('Error saving sketch:', err);
                setSelectedId(prevSelected);
            } finally {
                setIsSaving(false);
            }
        }, 30);
    };

    const handleCreateProposalFromSketch = async () => {
        if (!onCreateProposal || isSaving) return;
        const hasFenceOrGate = elements.some(e => e.kind === 'fence' || e.kind === 'gate');
        if (!hasFenceOrGate) {
            alert('Draw at least one fence run or gate on the canvas before creating a formal proposal.');
            return;
        }
        setIsSaving(true);
        const prevSelected = selectedId;
        setSelectedId(null);
        setHoverPoint(null);
        setShowTakeoffModal(false);
        setTimeout(async () => {
            try {
                const previewUrl = await exportCanvasToPng(true);
                const payload: FenceSketchData = {
                    elements,
                    notes: sketchNotes,
                    backgroundImage: bgImage,
                    scaleFtPerSquare,
                    updatedAt: new Date().toISOString(),
                    summary: computeSketchSummary(elements)
                };
                await onCreateProposal(payload, previewUrl, fenceRates);
            } catch (err) {
                console.error('Error converting sketch to proposal:', err);
                setSelectedId(prevSelected);
            } finally {
                setIsSaving(false);
            }
        }, 30);
    };

    const handleDownloadPng = async () => {
        const pngUrl = await exportCanvasToPng();
        if (!pngUrl) return;
        const a = document.createElement('a');
        a.href = pngUrl;
        const safeName = (projectAddress || clientName || 'Fence-Lead').replace(/[\\/:*?"<>|]/g, '').trim();
        a.download = `Fence Sketch - ${safeName}.png`;
        a.click();
    };

    // 2-Page Architectural Blueprint PDF: Page 1 Site Layout + Page 2 Broken-Down Material Takeoff & Total Estimate
    const handleDownloadPdf = async () => {
        const pngUrl = await exportCanvasToPng();
        if (!pngUrl) return;

        const report = calculateFenceTakeoff(elements, fenceRates);
        const fmtMoney = (val: number) =>
            `$${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        const dateStr = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

        const doc = new jsPDF({ orientation: 'landscape', format: 'letter', unit: 'mm' });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();

        // ─────────────────────────────────────────────────────────────────────
        // PAGE 1: ARCHITECTURAL SITE LAYOUT BLUEPRINT
        // ─────────────────────────────────────────────────────────────────────
        doc.setFillColor(10, 25, 47);
        doc.rect(0, 0, pageW, 22, 'F');
        doc.setFillColor(16, 185, 129);
        doc.rect(0, 22, pageW, 1.2, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13.5);
        doc.setTextColor(255, 255, 255);
        doc.text('COASTAL VA FENCING  —  ARCHITECTURAL SITE LAYOUT', 12, 11);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(52, 211, 153);
        doc.text('100% FULLY INSURED  •  FENCING INSTALLATION, DEMO & FIELD MEASUREMENTS', 12, 17);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(226, 232, 240);
        doc.text(`${dateStr}   |   PAGE 1 OF 2`, pageW - 12, 11, { align: 'right' });

        doc.setFontSize(8);
        doc.setTextColor(52, 211, 153);
        doc.text(`ESTIMATED TOTAL: ${fmtMoney(report.grandTotal)}`, pageW - 12, 17, { align: 'right' });

        // Blueprint Sheet Area
        const imgY = 25.5;
        const maxH = pageH - 55;
        const maxW = pageW - 24;
        const ratio = CANVAS_W / CANVAS_H;
        let finalW = maxW;
        let finalH = finalW / ratio;
        if (finalH > maxH) {
            finalH = maxH;
            finalW = finalH * ratio;
        }
        const imgX = (pageW - finalW) / 2;

        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.4);
        doc.rect(imgX - 0.5, imgY - 0.5, finalW + 1, finalH + 1);
        doc.addImage(pngUrl, 'PNG', imgX, imgY, finalW, finalH);

        // Architectural Title Block at Bottom of Page 1
        const tbY = pageH - 27;
        const tbH = 21;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(12, tbY, pageW - 24, tbH, 2, 2, 'FD');

        const col1X = 12;
        const col2X = 96;
        const col3X = 196;
        doc.line(col2X, tbY, col2X, tbY + tbH);
        doc.line(col3X, tbY, col3X, tbY + tbH);

        // Col 1: Client & Fence Height
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(100, 116, 139);
        doc.text('CLIENT & PROJECT SITE', col1X + 4, tbY + 4.3);
        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);
        doc.text(`${clientName || 'Valued Client'}`, col1X + 4, tbY + 9);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.4);
        doc.setTextColor(71, 85, 105);
        doc.text(`${projectAddress || 'Site Location'}`, col1X + 4, tbY + 13.5);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.4);
        doc.setTextColor(15, 118, 110);
        doc.text(`Fence Height: ${report.heightsSummary}   •   Scale: ${activeScaleCfg.label} (1 Grid = ${activeScaleCfg.gridFt}')`, col1X + 4, tbY + 18);

        // Col 2: Quick Takeoff & Price Summary
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(100, 116, 139);
        doc.text('TAKEOFF & INVESTMENT SUMMARY (SEE PAGE 2 FOR FULL LIST)', col2X + 4, tbY + 4.3);
        doc.setFontSize(7.8);
        doc.setTextColor(5, 150, 105);
        doc.text(
            `Build: ${report.totalBuildLF} LF  |  Panels: ${report.totalPanels}  |  Posts: ${report.totalPosts}  |  Concrete: ${report.concreteBags} bags`,
            col2X + 4,
            tbY + 9
        );
        doc.setTextColor(185, 28, 28);
        doc.text(
            `Demo: ${report.totalDemoLF} LF  |  Gates: ${report.singleGates} Single, ${report.doubleGates} Double${report.totalWoodPickets > 0 ? `  |  Pickets: ${report.totalWoodPickets}` : ''}`,
            col2X + 4,
            tbY + 13.5
        );
        doc.setFontSize(8.8);
        doc.setTextColor(10, 25, 47);
        doc.text(`TOTAL TO PAY: ${fmtMoney(report.grandTotal)}`, col2X + 4, tbY + 18.2);

        // Col 3: Field Notes
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(100, 116, 139);
        doc.text('FIELD NOTES', col3X + 4, tbY + 4.3);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(51, 65, 85);
        const noteLines = doc.splitTextToSize(sketchNotes.trim() || 'No additional field notes.', pageW - 12 - col3X - 8);
        doc.text(noteLines.slice(0, 3), col3X + 4, tbY + 9);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(148, 163, 184);
        doc.text('Coastal VA Fencing  •  100% Fully Insured  •  Chesapeake, VA', pageW / 2, pageH - 2.3, { align: 'center' });

        // ─────────────────────────────────────────────────────────────────────
        // PAGE 2: BROKEN-DOWN MATERIAL LIST & PRICE ESTIMATE REPORT
        // ─────────────────────────────────────────────────────────────────────
        doc.addPage('letter', 'landscape');

        // Header Band Page 2
        doc.setFillColor(10, 25, 47);
        doc.rect(0, 0, pageW, 22, 'F');
        doc.setFillColor(16, 185, 129);
        doc.rect(0, 22, pageW, 1.2, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13.5);
        doc.setTextColor(255, 255, 255);
        doc.text('COASTAL VA FENCING  —  MATERIAL TAKEOFF & PRICE REPORT', 12, 11);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(52, 211, 153);
        doc.text(
            `CLIENT: ${clientName || 'Valued Client'}   •   SITE: ${projectAddress || 'Site Location'}   •   FENCE HEIGHT: ${report.heightsSummary.toUpperCase()}`,
            12,
            17
        );

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(226, 232, 240);
        doc.text(`${dateStr}   |   PAGE 2 OF 2`, pageW - 12, 11, { align: 'right' });

        doc.setFontSize(8);
        doc.setTextColor(52, 211, 153);
        doc.text('100% FULLY INSURED', pageW - 12, 17, { align: 'right' });

        // 4 Top KPI Summary Cards
        const cardY = 27;
        const cardH = 21;
        const cardGap = 4;
        const cardW = (pageW - 24 - cardGap * 3) / 4;

        // Card 1: Total To Pay (Highlight Navy/Emerald)
        doc.setFillColor(10, 25, 47);
        doc.roundedRect(12, cardY, cardW, cardH, 2.2, 2.2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(52, 211, 153);
        doc.text('TOTAL ESTIMATED TO PAY', 16, cardY + 5.5);
        doc.setFontSize(15);
        doc.setTextColor(255, 255, 255);
        doc.text(fmtMoney(report.grandTotal), 16, cardY + 13.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(148, 163, 184);
        doc.text('Materials, Labor & Gates Included', 16, cardY + 18.2);

        // Card 2: Fence Footage & Height
        const c2X = 12 + (cardW + cardGap);
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(c2X, cardY, cardW, cardH, 2.2, 2.2, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text('FENCE FOOTAGE & HEIGHT', c2X + 4, cardY + 5.5);
        doc.setFontSize(12);
        doc.setTextColor(15, 23, 42);
        doc.text(`${report.totalBuildLF} LF  (${report.heightsSummary})`, c2X + 4, cardY + 12.8);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(185, 28, 28);
        doc.text(`Demolition: ${report.totalDemoLF} LF   •   Gates: ${report.singleGates}S / ${report.doubleGates}D`, c2X + 4, cardY + 18.2);

        // Card 3: Posts Breakdown & Concrete
        const c3X = 12 + (cardW + cardGap) * 2;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(c3X, cardY, cardW, cardH, 2.2, 2.2, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text('POSTS & CONCRETE BAGS', c3X + 4, cardY + 5.5);
        doc.setFontSize(11.5);
        doc.setTextColor(15, 23, 42);
        doc.text(`${report.totalPosts} Posts  •  ${report.concreteBags} Bags`, c3X + 4, cardY + 12.8);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.9);
        doc.setTextColor(71, 85, 105);
        doc.text(`Corner: ${report.cornerPosts} | End: ${report.endPosts} | Line: ${report.linePosts} | Gate: ${report.gatePosts}`, c3X + 4, cardY + 18.2);

        // Card 4: Panels / Pickets
        const c4X = 12 + (cardW + cardGap) * 3;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(c4X, cardY, cardW, cardH, 2.2, 2.2, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text('PANELS / SECTIONS & PICKETS', c4X + 4, cardY + 5.5);
        doc.setFontSize(12);
        doc.setTextColor(5, 150, 105);
        doc.text(
            report.totalWoodPickets > 0
                ? `${report.totalPanels} Panels • ${report.totalWoodPickets} Pickets`
                : `${report.totalPanels} Panels / Sections`,
            c4X + 4,
            cardY + 12.8
        );
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(71, 85, 105);
        doc.text(
            report.totalWoodRails > 0
                ? `2×4×8' Rails: ${report.totalWoodRails} pcs`
                : `Materials: ${report.groups.map(g => `${g.materialName.split(' ')[0]} ${g.heightFt}`).join(', ') || 'Demo Only'}`,
            c4X + 4,
            cardY + 18.2
        );

        // SECTION 1: PRICE ESTIMATE BREAKDOWN TABLE
        let cursorY = cardY + cardH + 7;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(10, 25, 47);
        doc.text('1. PRICE ESTIMATE BREAKDOWN (TOTAL TO PAY)', 12, cursorY);

        const costRows = report.costLines.length > 0
            ? report.costLines.map(line => [
                line.description,
                `${line.qty} ${line.unit}`,
                `${fmtMoney(line.unitPrice)} / ${line.unit}`,
                fmtMoney(line.subtotal)
            ])
            : [['No billable fence runs or gates drawn yet', '—', '—', '$0.00']];

        autoTable(doc, {
            startY: cursorY + 2.5,
            margin: { left: 12, right: 12 },
            head: [['Scope Description & Fence Height', 'Quantity', 'Unit Rate', 'Subtotal']],
            body: costRows,
            foot: [['TOTAL ESTIMATED INVESTMENT (AMOUNT TO PAY)', '', '', fmtMoney(report.grandTotal)]],
            theme: 'grid',
            headStyles: { fillColor: [10, 25, 47], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold', cellPadding: 2.3 },
            bodyStyles: { fontSize: 8, textColor: [30, 41, 59], cellPadding: 2.1 },
            footStyles: { fillColor: [236, 253, 245], textColor: [6, 95, 70], fontSize: 9, fontStyle: 'bold', cellPadding: 2.6 },
            columnStyles: {
                0: { cellWidth: 135 },
                1: { halign: 'center', cellWidth: 35 },
                2: { halign: 'right', cellWidth: 40 },
                3: { halign: 'right', fontStyle: 'bold' }
            }
        });

        cursorY = ((doc as any).lastAutoTable?.finalY || cursorY + 30) + 7;

        // SECTION 2: BROKEN-DOWN MATERIAL LIST (CREW TAKEOFF)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(10, 25, 47);
        doc.text('2. BROKEN-DOWN MATERIAL LIST (CREW TAKEOFF — PANELS, POSTS, CONCRETE & PICKETS)', 12, cursorY);

        const materialRows = report.materialList.length > 0
            ? report.materialList.map(m => [m.item, m.specification, String(m.qty), m.unit, m.notes])
            : [['No new-build materials required (Demo-only or empty sketch)', '—', '0', '—', '—']];

        autoTable(doc, {
            startY: cursorY + 2.5,
            margin: { left: 12, right: 12, bottom: 14 },
            head: [['Material Item', 'Specification / Height', 'Qty Needed', 'Unit', 'Crew Takeoff Notes']],
            body: materialRows,
            foot: [[
                `POSTS SUMMARY: ${report.totalPosts} Total Posts (Corner: ${report.cornerPosts} | End: ${report.endPosts} | Line: ${report.linePosts} | Gate: ${report.gatePosts})`,
                `Concrete: ${report.concreteBags} Bags`,
                `${report.totalPanels}`,
                'panels',
                report.totalWoodPickets > 0 ? `Wood Pickets: ${report.totalWoodPickets} pcs` : `Height: ${report.heightsSummary}`
            ]],
            theme: 'striped',
            headStyles: { fillColor: [15, 118, 110], textColor: [255, 255, 255], fontSize: 8, fontStyle: 'bold', cellPadding: 2.2 },
            bodyStyles: { fontSize: 7.8, textColor: [30, 41, 59], cellPadding: 2.0 },
            footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontSize: 7.8, fontStyle: 'bold', cellPadding: 2.4 },
            columnStyles: {
                0: { fontStyle: 'bold', cellWidth: 62 },
                1: { cellWidth: 74 },
                2: { halign: 'center', fontStyle: 'bold', cellWidth: 22 },
                3: { halign: 'center', cellWidth: 20 },
                4: { cellWidth: 'auto' }
            }
        });

        // Footer on final page(s)
        const totalPages = doc.getNumberOfPages();
        for (let p = 2; p <= totalPages; p++) {
            doc.setPage(p);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6.8);
            doc.setTextColor(148, 163, 184);
            doc.text(
                'Coastal VA Fencing  •  100% Fully Insured  •  Chesapeake, VA  •  Material quantities are field estimates based on CAD layout; verify on site prior to ordering.',
                pageW / 2,
                pageH - 3,
                { align: 'center' }
            );
        }

        const safeName = (projectAddress || clientName || 'Fence-Lead').replace(/[\\/:*?"<>|]/g, '').trim();
        doc.save(`Fence Takeoff & Layout - ${safeName}.pdf`);
    };

    const handleClearAll = () => {
        if (elements.length === 0) return;
        if (window.confirm('Clear all drawn elements on the canvas?')) {
            pushHistory([]);
            setSelectedId(null);
            setLastChainPoint(null);
        }
    };

    // ── AUTOMATIC 2D ANTI-COLLISION LABEL LAYOUT ENGINE ──
    // Prevents fence measurement pills, gate pills, and text notes from EVER overlapping each other or lines/houses!
    const resolvedLabels = useMemo(() => {
        type Rect = { x1: number; y1: number; x2: number; y2: number };
        type PlacedLabel = { x: number; y: number; w: number; h: number; anchorX: number; anchorY: number };

        const map = new Map<string, PlacedLabel>();
        const placedRects: Rect[] = [];

        const makeRect = (cx: number, cy: number, w: number, h: number): Rect => ({
            x1: cx - w / 2,
            y1: cy - h / 2,
            x2: cx + w / 2,
            y2: cy + h / 2
        });

        const rectsOverlap = (a: Rect, b: Rect, pad = 6): boolean =>
            a.x1 - pad < b.x2 && a.x2 + pad > b.x1 && a.y1 - pad < b.y2 && a.y2 + pad > b.y1;

        const rectIntersectsSeg = (r: Rect, x1: number, y1: number, x2: number, y2: number, pad = 4): boolean => {
            const minX = Math.min(x1, x2), maxX = Math.max(x1, x2);
            const minY = Math.min(y1, y2), maxY = Math.max(y1, y2);
            if (r.x2 + pad < minX || r.x1 - pad > maxX || r.y2 + pad < minY || r.y1 - pad > maxY) return false;
            const steps = 6;
            for (let i = 0; i <= steps; i++) {
                const t = i / steps;
                const px = x1 + (x2 - x1) * t;
                const py = y1 + (y2 - y1) * t;
                if (px >= r.x1 - pad && px <= r.x2 + pad && py >= r.y1 - pad && py <= r.y2 + pad) return true;
            }
            return false;
        };

        const boxRects: Rect[] = [];
        const fenceSegs: { id: string; x1: number; y1: number; x2: number; y2: number }[] = [];
        const gateArcs: { id: string; rect: Rect }[] = [];

        for (const el of elements) {
            if (el.kind === 'text') {
                const tw = Math.max(54, (el.text || '').length * (el.fontSize * 0.62) + 20);
                const th = el.fontSize + 14;
                placedRects.push(makeRect(el.x, el.y, tw, th));
            } else if (el.kind === 'box') {
                boxRects.push({ x1: el.x, y1: el.y, x2: el.x + el.width, y2: el.y + el.height });
            } else if (el.kind === 'fence') {
                fenceSegs.push({ id: el.id, x1: el.x1, y1: el.y1, x2: el.x2, y2: el.y2 });
            } else if (el.kind === 'gate') {
                const isDouble = el.gateType === 'double';
                const span = isDouble ? 80 : 48;
                const half = span / 2;
                const leaf = isDouble ? half : span;
                const dir = el.flip ? -1 : 1;
                const rad = (el.rotation * Math.PI) / 180;
                const cos = Math.cos(rad), sin = Math.sin(rad);
                const localCy = (dir * leaf) / 2;
                const arcCx = el.x - sin * localCy;
                const arcCy = el.y + cos * localCy;
                const bw = Math.abs(cos) * span + Math.abs(sin) * leaf;
                const bh = Math.abs(sin) * span + Math.abs(cos) * leaf;
                gateArcs.push({ id: el.id, rect: makeRect(arcCx, arcCy, bw, bh) });
            }
        }

        const scoreCandidate = (
            cx: number,
            cy: number,
            w: number,
            h: number,
            anchorX: number,
            anchorY: number,
            selfId: string,
            priorityOrderBias: number
        ): number => {
            const rect = makeRect(cx, cy, w, h);
            let cost = priorityOrderBias;

            if (rect.x1 < 12 || rect.x2 > CANVAS_W - 12 || rect.y1 < 12 || rect.y2 > CANVAS_H - 12) {
                cost += 25000;
            }
            for (const pr of placedRects) {
                if (rectsOverlap(rect, pr, 6)) cost += 12000;
            }
            for (const br of boxRects) {
                if (rectsOverlap(rect, br, 3)) cost += 650;
            }
            for (const seg of fenceSegs) {
                if (rectIntersectsSeg(rect, seg.x1, seg.y1, seg.x2, seg.y2, seg.id === selfId ? 2 : 5)) {
                    cost += seg.id === selfId ? 450 : 380;
                }
            }
            for (const ga of gateArcs) {
                if (rectsOverlap(rect, ga.rect, 2)) cost += 220;
            }
            cost += Math.hypot(cx - anchorX, cy - anchorY) * 1.1;
            return cost;
        };

        const clampPos = (cx: number, cy: number, w: number, h: number) => ({
            x: Math.max(w / 2 + 12, Math.min(CANVAS_W - w / 2 - 12, cx)),
            y: Math.max(h / 2 + 12, Math.min(CANVAS_H - h / 2 - 12, cy))
        });

        const fenceItems = elements
            .filter((e): e is FenceLineElement => e.kind === 'fence')
            .map((el) => {
                const mode = resolveWorkMode(el);
                const matKey: Exclude<FenceStyle, 'demo'> = el.style === 'demo' ? 'wood' : el.style;
                const matCfg = MATERIAL_STYLES[matKey];
                const dx = el.x2 - el.x1;
                const dy = el.y2 - el.y1;
                const lenPx = Math.hypot(dx, dy);
                const midX = (el.x1 + el.x2) / 2;
                const midY = (el.y1 + el.y2) / 2;
                const lenStr = el.lengthFt ? `${el.lengthFt}'` : '';
                const hTag = el.heightFt || '6ft';
                const modeTag = mode === 'demo'
                    ? 'DEMO'
                    : mode === 'demo_and_build'
                        ? `${hTag} DEMO+${matCfg.short.toUpperCase()}`
                        : `${hTag} ${matCfg.short}`;
                const badgeText = [lenStr, el.label || (lenStr ? modeTag : '')].filter(Boolean).join(' ');
                const w = Math.max(54, badgeText.length * 6.3 + 16);
                const h = 20;
                return { el, dx, dy, lenPx, midX, midY, badgeText, w, h };
            })
            .filter(item => item.badgeText && item.lenPx >= 14);

        const gateItems = elements
            .filter((e): e is GateElement => e.kind === 'gate')
            .map((el) => {
                const isDouble = el.gateType === 'double';
                const text = `${el.widthFt}' ${isDouble ? 'DBL GATE' : 'GATE'}`;
                const w = Math.max(isDouble ? 74 : 58, text.length * 6.4 + 14);
                const h = 19;
                return { el, isDouble, w, h };
            });

        // Pass 1: Respect user's manually dragged labels FIRST
        for (const item of fenceItems) {
            if (typeof item.el.labelOffsetX === 'number' && typeof item.el.labelOffsetY === 'number') {
                const p = clampPos(item.midX + item.el.labelOffsetX, item.midY + item.el.labelOffsetY, item.w, item.h);
                map.set(item.el.id, { x: p.x, y: p.y, w: item.w, h: item.h, anchorX: item.midX, anchorY: item.midY });
                placedRects.push(makeRect(p.x, p.y, item.w, item.h));
            }
        }
        for (const item of gateItems) {
            if (typeof item.el.labelOffsetX === 'number' && typeof item.el.labelOffsetY === 'number') {
                const p = clampPos(item.el.x + item.el.labelOffsetX, item.el.y + item.el.labelOffsetY, item.w, item.h);
                map.set(item.el.id, { x: p.x, y: p.y, w: item.w, h: item.h, anchorX: item.el.x, anchorY: item.el.y });
                placedRects.push(makeRect(p.x, p.y, item.w, item.h));
            }
        }

        // Pass 2: Auto-place Fences (sorted top-to-bottom so upper DEMO lines sit above and lower lines separate cleanly!)
        const sortedFences = [...fenceItems]
            .filter(item => !map.has(item.el.id))
            .sort((a, b) => a.midY - b.midY || a.midX - b.midX);

        for (const item of sortedFences) {
            const { el, dx, dy, lenPx, midX, midY, w, h } = item;
            const nx = lenPx > 0 ? -dy / lenPx : 0;
            const ny = lenPx > 0 ? dx / lenPx : 0;
            const tx = lenPx > 0 ? dx / lenPx : 1;
            const ty = lenPx > 0 ? dy / lenPx : 0;

            let outNx = nx, outNy = ny;
            if (Math.abs(outNy) > 0.08) {
                if (outNy > 0) { outNx = -outNx; outNy = -outNy; }
            } else if (outNx > 0) {
                outNx = -outNx; outNy = -outNy;
            }

            const c1 = Math.abs(outNx) * (w / 2) + Math.abs(outNy) * (h / 2) + 12;
            const slide1 = Math.max(w * 0.62, Math.min(lenPx * 0.34, 90));
            const slide2 = Math.max(w * 0.95, Math.min(lenPx * 0.48, 145));

            const candidates: { x: number; y: number; bias: number }[] = [
                { x: midX + outNx * c1, y: midY + outNy * c1, bias: 0 },
                { x: midX - outNx * c1, y: midY - outNy * c1, bias: 8 },
                { x: midX + outNx * c1 - tx * slide1, y: midY + outNy * c1 - ty * slide1, bias: 14 },
                { x: midX + outNx * c1 + tx * slide1, y: midY + outNy * c1 + ty * slide1, bias: 14 },
                { x: midX - outNx * c1 - tx * slide1, y: midY - outNy * c1 - ty * slide1, bias: 18 },
                { x: midX - outNx * c1 + tx * slide1, y: midY - outNy * c1 + ty * slide1, bias: 18 },
                { x: midX + outNx * (c1 + 26), y: midY + outNy * (c1 + 26), bias: 22 },
                { x: midX - outNx * (c1 + 26), y: midY - outNy * (c1 + 26), bias: 26 },
                { x: midX + outNx * (c1 + 52), y: midY + outNy * (c1 + 52), bias: 34 },
                { x: midX - outNx * (c1 + 52), y: midY - outNy * (c1 + 52), bias: 38 },
                { x: midX - tx * slide2 + outNx * c1, y: midY - ty * slide2 + outNy * c1, bias: 30 },
                { x: midX + tx * slide2 + outNx * c1, y: midY + ty * slide2 + outNy * c1, bias: 30 },
                { x: midX - tx * slide2 - outNx * c1, y: midY - ty * slide2 - outNy * c1, bias: 34 },
                { x: midX + tx * slide2 - outNx * c1, y: midY + ty * slide2 - outNy * c1, bias: 34 },
                { x: midX - tx * (lenPx / 2 + w / 2 + 16), y: midY - ty * (lenPx / 2 + w / 2 + 16), bias: 36 },
                { x: midX + tx * (lenPx / 2 + w / 2 + 16), y: midY + ty * (lenPx / 2 + w / 2 + 16), bias: 36 },
                { x: midX + outNx * (c1 + 78), y: midY + outNy * (c1 + 78), bias: 50 },
                { x: midX - outNx * (c1 + 78), y: midY - outNy * (c1 + 78), bias: 54 },
                { x: midX - tx * slide1 + outNx * (c1 + 48), y: midY - ty * slide1 + outNy * (c1 + 48), bias: 48 },
                { x: midX + tx * slide1 - outNx * (c1 + 48), y: midY + ty * slide1 - outNy * (c1 + 48), bias: 48 }
            ];

            let best = clampPos(candidates[0].x, candidates[0].y, w, h);
            let bestCost = Infinity;
            for (const cand of candidates) {
                const p = clampPos(cand.x, cand.y, w, h);
                const cost = scoreCandidate(p.x, p.y, w, h, midX, midY, el.id, cand.bias);
                if (cost < bestCost) {
                    bestCost = cost;
                    best = p;
                }
            }

            map.set(el.id, { x: best.x, y: best.y, w, h, anchorX: midX, anchorY: midY });
            placedRects.push(makeRect(best.x, best.y, w, h));
        }

        // Pass 3: Auto-place Gates in world-space horizontal pills (NEVER overlap fence pills or swing arcs!)
        for (const item of gateItems) {
            if (map.has(item.el.id)) continue;
            const { el, isDouble, w, h } = item;
            const span = isDouble ? 80 : 48;
            const half = span / 2;
            const leaf = isDouble ? half : span;
            const dir = el.flip ? -1 : 1;
            const rad = (el.rotation * Math.PI) / 180;
            const cos = Math.cos(rad), sin = Math.sin(rad);
            const swNx = -sin * dir;
            const swNy = cos * dir;
            const oppNx = -swNx;
            const oppNy = -swNy;

            const oppDist = Math.abs(oppNx) * (w / 2) + Math.abs(oppNy) * (h / 2) + 12;
            const tipDist = leaf + Math.abs(swNx) * (w / 2) + Math.abs(swNy) * (h / 2) + 10;
            const sideDist = half + w / 2 + 12;

            const candidates: { x: number; y: number; bias: number }[] = [
                { x: el.x + swNx * tipDist, y: el.y + swNy * tipDist, bias: 2 },
                { x: el.x + oppNx * oppDist, y: el.y + oppNy * oppDist, bias: 0 },
                { x: el.x + swNx * tipDist - cos * (w * 0.65), y: el.y + swNy * tipDist - sin * (w * 0.65), bias: 12 },
                { x: el.x + swNx * tipDist + cos * (w * 0.65), y: el.y + swNy * tipDist + sin * (w * 0.65), bias: 12 },
                { x: el.x + oppNx * oppDist - cos * (w * 0.8), y: el.y + oppNy * oppDist - sin * (w * 0.8), bias: 16 },
                { x: el.x + oppNx * oppDist + cos * (w * 0.8), y: el.y + oppNy * oppDist + sin * (w * 0.8), bias: 16 },
                { x: el.x - cos * sideDist, y: el.y - sin * sideDist, bias: 22 },
                { x: el.x + cos * sideDist, y: el.y + sin * sideDist, bias: 22 },
                { x: el.x + swNx * (tipDist + 26), y: el.y + swNy * (tipDist + 26), bias: 28 },
                { x: el.x + oppNx * (oppDist + 28), y: el.y + oppNy * (oppDist + 28), bias: 30 },
                { x: el.x + swNx * (tipDist + 52), y: el.y + swNy * (tipDist + 52), bias: 42 },
                { x: el.x + oppNx * (oppDist + 56), y: el.y + oppNy * (oppDist + 56), bias: 44 }
            ];

            let best = clampPos(candidates[0].x, candidates[0].y, w, h);
            let bestCost = Infinity;
            for (const cand of candidates) {
                const p = clampPos(cand.x, cand.y, w, h);
                const cost = scoreCandidate(p.x, p.y, w, h, el.x, el.y, el.id, cand.bias);
                if (cost < bestCost) {
                    bestCost = cost;
                    best = p;
                }
            }

            map.set(el.id, { x: best.x, y: best.y, w, h, anchorX: el.x, anchorY: el.y });
            placedRects.push(makeRect(best.x, best.y, w, h));
        }

        return map;
    }, [elements]);

    const getPillEdgePoint = (anchorX: number, anchorY: number, labelX: number, labelY: number, w: number, h: number) => {
        const vx = anchorX - labelX;
        const vy = anchorY - labelY;
        const hw = w / 2;
        const hh = h / 2;
        if (Math.abs(vx) < 0.001 && Math.abs(vy) < 0.001) return { x: labelX, y: labelY };
        const tx = Math.abs(vx) > 0.001 ? hw / Math.abs(vx) : Infinity;
        const ty = Math.abs(vy) > 0.001 ? hh / Math.abs(vy) : Infinity;
        const t = Math.min(tx, ty, 1);
        return { x: labelX + vx * t, y: labelY + vy * t };
    };

    // ── RENDERERS ──
    const renderFenceElement = (el: FenceLineElement, isDraft = false) => {
        const mode = resolveWorkMode(el);
        const matKey: Exclude<FenceStyle, 'demo'> = el.style === 'demo' ? 'wood' : el.style;
        const matCfg = MATERIAL_STYLES[matKey];

        const isSelected = !isDraft && !presentationMode && el.id === selectedId;
        const dx = el.x2 - el.x1;
        const dy = el.y2 - el.y1;
        const lenPx = Math.hypot(dx, dy);
        const midX = (el.x1 + el.x2) / 2;
        const midY = (el.y1 + el.y2) / 2;
        const angleDeg = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360);

        const nx = lenPx > 0 ? -dy / lenPx : 0;
        const ny = lenPx > 0 ? dx / lenPx : 0;

        const primaryColor = mode === 'demo'
            ? '#dc2626'
            : mode === 'demo_and_build'
                ? '#9333ea'
                : matCfg.color;

        // Real-scale architectural post spacing (8ft bays for wood/vinyl, 6ft aluminum, 10ft chain link)
        const bayFt = matKey === 'aluminum' ? 6 : matKey === 'chainlink' ? 10 : 8;
        const postSpacingPx = Math.max(36, bayFt * pxPerFt);
        const postCount = Math.max(2, Math.round(lenPx / postSpacingPx) + 1);
        const posts: { x: number; y: number }[] = [];
        for (let i = 0; i < postCount; i++) {
            const t = postCount === 1 ? 0 : i / (postCount - 1);
            posts.push({ x: el.x1 + dx * t, y: el.y1 + dy * t });
        }

        const lenStr = el.lengthFt ? `${el.lengthFt}'` : '';
        const hTag = el.heightFt || '6ft';
        const modeTag = mode === 'demo'
            ? 'DEMO'
            : mode === 'demo_and_build'
                ? `${hTag} DEMO+${matCfg.short.toUpperCase()}`
                : `${hTag} ${matCfg.short}`;
        const badgeText = [lenStr, el.label || (lenStr ? modeTag : '')].filter(Boolean).join(' ');
        const badgeW = Math.max(54, badgeText.length * 6.3 + 16);
        const badgeH = 20;

        // Offset measurement pill ABOVE / OUTSIDE the fence line so it NEVER covers the line or posts!
        let outNx = nx;
        let outNy = ny;
        if (Math.abs(outNy) > 0.08) {
            if (outNy > 0) { outNx = -outNx; outNy = -outNy; } // Always place ABOVE horizontal/sloped lines
        } else {
            if (outNx > 0) { outNx = -outNx; outNy = -outNy; } // Always place cleanly to LEFT of vertical lines
        }
        const labelClearance = Math.abs(outNx) * (badgeW / 2) + Math.abs(outNy) * (badgeH / 2) + 10;
        const labelX = Math.max(badgeW / 2 + 14, Math.min(CANVAS_W - badgeW / 2 - 14, midX + outNx * labelClearance));
        const labelY = Math.max(badgeH / 2 + 14, Math.min(CANVAS_H - badgeH / 2 - 14, midY + outNy * labelClearance));

        return (
            <g
                key={el.id}
                onPointerDown={(e) => {
                    if (isDraft || presentationMode) return;
                    if (activeTool === 'select') {
                        startElementDrag(e, el, 'move');
                    }
                }}
                style={{ cursor: activeTool === 'select' && !presentationMode ? 'move' : 'crosshair' }}
                opacity={isDraft ? 0.85 : 1}
            >
                <line x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2} stroke="transparent" strokeWidth={26} />

                {isSelected && (
                    <line
                        data-selection-ui="true"
                        x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2}
                        stroke={mode === 'demo' ? '#ef4444' : mode === 'demo_and_build' ? '#a855f7' : '#10b981'}
                        strokeWidth={18}
                        strokeOpacity={0.22}
                        strokeLinecap="round"
                    />
                )}

                {mode === 'demo_and_build' ? (
                    <>
                        <line x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2} stroke="#e9d5ff" strokeWidth={11} strokeLinecap="round" />
                        <line
                            x1={el.x1 + nx * 3.5} y1={el.y1 + ny * 3.5}
                            x2={el.x2 + nx * 3.5} y2={el.y2 + ny * 3.5}
                            stroke="#dc2626" strokeWidth={2.5} strokeDasharray="6 5" strokeLinecap="round"
                        />
                        <line
                            x1={el.x1 - nx * 2.2} y1={el.y1 - ny * 2.2}
                            x2={el.x2 - nx * 2.2} y2={el.y2 - ny * 2.2}
                            stroke="#9333ea" strokeWidth={4.6} strokeLinecap="round"
                        />
                    </>
                ) : mode === 'demo' ? (
                    <>
                        <line
                            x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2}
                            stroke="#dc2626" strokeWidth={4} strokeDasharray="8 6" strokeLinecap="round"
                        />
                        {posts.slice(1, -1).map((p, idx) => (
                            <g key={`x-${idx}`} stroke="#dc2626" strokeWidth={1.9} strokeLinecap="round">
                                <line x1={p.x - 4} y1={p.y - 4} x2={p.x + 4} y2={p.y + 4} />
                                <line x1={p.x + 4} y1={p.y - 4} x2={p.x - 4} y2={p.y + 4} />
                            </g>
                        ))}
                    </>
                ) : (
                    <>
                        <line
                            x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2}
                            stroke={matCfg.color} strokeWidth={matCfg.strokeWidth} strokeDasharray={matCfg.dash} strokeLinecap="round"
                        />
                        {matKey === 'vinyl' && (
                            <line x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2} stroke="#e0f2fe" strokeWidth={1.6} strokeLinecap="round" />
                        )}
                    </>
                )}

                {posts.map((p, idx) => {
                    const isEnd = idx === 0 || idx === posts.length - 1;
                    if (mode === 'demo' && !isEnd) return null;
                    const size = isEnd ? 9 : 5.2;
                    return (
                        <rect
                            key={idx}
                            x={p.x - size / 2} y={p.y - size / 2} width={size} height={size} rx={1.5}
                            fill={isEnd ? primaryColor : '#ffffff'} stroke={primaryColor} strokeWidth={isEnd ? 1.5 : 1.8}
                        />
                    );
                })}

                {/* Floating Measurement Label — Rendered inside draft only; placed fences render in the top Anti-Collision Label Layer! */}
                {isDraft && badgeText && lenPx >= 14 && (
                    <g>
                        <line
                            x1={midX + outNx * 4}
                            y1={midY + outNy * 4}
                            x2={labelX - outNx * (badgeW / 2)}
                            y2={labelY - outNy * (badgeH / 2)}
                            stroke={primaryColor}
                            strokeWidth={1}
                            strokeOpacity={0.45}
                            strokeDasharray="2 2"
                            pointerEvents="none"
                        />
                        <g transform={`translate(${labelX}, ${labelY})`}>
                            <rect
                                x={-badgeW / 2} y={-badgeH / 2} width={badgeW} height={badgeH} rx={6}
                                fill={mode === 'demo_and_build' ? '#faf5ff' : mode === 'demo' ? '#fef2f2' : '#ffffff'}
                                fillOpacity={0.96}
                                stroke={primaryColor} strokeWidth={1.35}
                            />
                            <text
                                x={0} y={3.5} textAnchor="middle"
                                fontSize={10} fontWeight="800"
                                fontFamily="system-ui, -apple-system, sans-serif" fill={primaryColor}
                            >
                                {badgeText}
                            </text>
                        </g>
                    </g>
                )}

                {/* Live Floating Precision HUD while drawing (kept clear above cursor) */}
                {isDraft && lenPx >= 12 && (
                    <g data-selection-ui="true" transform={`translate(${Math.min(CANVAS_W - 100, el.x2 + 14)}, ${Math.max(24, el.y2 - 22)})`}>
                        <rect x={-2} y={-14} width={92} height={22} rx={7} fill="#0f172a" fillOpacity={0.94} />
                        <text x={44} y={0.5} textAnchor="middle" fontSize={10.5} fontWeight="800" fill="#34d399" fontFamily="system-ui, sans-serif">
                            {el.lengthFt || 0}' • {angleDeg}°
                        </text>
                    </g>
                )}

                {/* Touch-Friendly Endpoint Handles (22px hit zone for Apple Pencil & finger!) */}
                {isSelected && (
                    <g data-selection-ui="true">
                        <circle
                            cx={el.x1} cy={el.y1} r={22} fill="transparent" style={{ cursor: 'grab' }}
                            onPointerDown={(e) => startElementDrag(e, el, 'endpoint1', true)}
                        />
                        <circle cx={el.x1} cy={el.y1} r={10} fill="#ffffff" stroke={primaryColor} strokeWidth={3.5} pointerEvents="none" />
                        <circle
                            cx={el.x2} cy={el.y2} r={22} fill="transparent" style={{ cursor: 'grab' }}
                            onPointerDown={(e) => startElementDrag(e, el, 'endpoint2', true)}
                        />
                        <circle cx={el.x2} cy={el.y2} r={10} fill="#ffffff" stroke={primaryColor} strokeWidth={3.5} pointerEvents="none" />
                    </g>
                )}
            </g>
        );
    };

    const renderBoxElement = (el: BoxElement, isDraft = false) => {
        const isSelected = !isDraft && !presentationMode && el.id === selectedId;
        return (
            <g
                key={el.id}
                onPointerDown={(e) => {
                    if (isDraft || presentationMode) return;
                    if (activeTool === 'select') startElementDrag(e, el, 'move');
                }}
                onDoubleClick={(e) => {
                    if (isDraft || presentationMode) return;
                    e.stopPropagation();
                    setSelectedId(el.id);
                    setActiveTool('select');
                }}
                style={{ cursor: activeTool === 'select' && !presentationMode ? 'move' : 'crosshair' }}
                opacity={isDraft ? 0.72 : 1}
            >
                <rect
                    x={el.x} y={el.y} width={el.width} height={el.height}
                    rx={el.preset === 'pool' ? 16 : 4}
                    fill={el.fillColor}
                    fillOpacity={bgImage ? 0.78 : 1}
                    stroke={isSelected ? '#10b981' : el.strokeColor}
                    strokeWidth={isSelected ? 3 : 2.2}
                />
                {el.preset === 'house' && el.width > 50 && el.height > 40 && (
                    <g stroke="#94a3b8" strokeWidth={1} strokeDasharray="4 3" opacity={0.75}>
                        <line x1={el.x} y1={el.y} x2={el.x + Math.min(el.width * 0.25, 35)} y2={el.y + el.height / 2} />
                        <line x1={el.x} y1={el.y + el.height} x2={el.x + Math.min(el.width * 0.25, 35)} y2={el.y + el.height / 2} />
                        <line x1={el.x + el.width} y1={el.y} x2={el.x + el.width - Math.min(el.width * 0.25, 35)} y2={el.y + el.height / 2} />
                        <line x1={el.x + el.width} y1={el.y + el.height} x2={el.x + el.width - Math.min(el.width * 0.25, 35)} y2={el.y + el.height / 2} />
                        <line
                            x1={el.x + Math.min(el.width * 0.25, 35)} y1={el.y + el.height / 2}
                            x2={el.x + el.width - Math.min(el.width * 0.25, 35)} y2={el.y + el.height / 2}
                        />
                    </g>
                )}
                {el.preset === 'deck' && el.height > 24 && (
                    <g stroke="#fdba74" strokeWidth={1}>
                        {Array.from({ length: Math.floor(el.height / 12) }).map((_, i) => (
                            <line key={i} x1={el.x + 2} y1={el.y + (i + 1) * 12} x2={el.x + el.width - 2} y2={el.y + (i + 1) * 12} />
                        ))}
                    </g>
                )}
                {el.width > 30 && el.height > 20 && (
                    <text
                        x={el.x + el.width / 2} y={el.y + el.height / 2 + 4}
                        textAnchor="middle"
                        fontSize={Math.min(14, Math.max(10, el.width / 10))}
                        fontWeight="800" letterSpacing="0.06em"
                        fontFamily="system-ui, -apple-system, sans-serif" fill={el.strokeColor}
                    >
                        {el.label}
                    </text>
                )}
                {isSelected && (
                    <g data-selection-ui="true">
                        <rect x={el.x - 2} y={el.y - 2} width={el.width + 4} height={el.height + 4} fill="none" stroke="#10b981" strokeWidth={1.6} strokeDasharray="4 4" />
                        <circle
                            cx={el.x + el.width} cy={el.y + el.height} r={24} fill="transparent"
                            style={{ cursor: 'nwse-resize' }}
                            onPointerDown={(e) => startElementDrag(e, el, 'resize', true)}
                        />
                        <rect x={el.x + el.width - 9} y={el.y + el.height - 9} width={18} height={18} rx={5} fill="#10b981" stroke="#ffffff" strokeWidth={2.5} pointerEvents="none" />
                    </g>
                )}
            </g>
        );
    };

    const renderGateElement = (el: GateElement) => {
        const isSelected = !presentationMode && el.id === selectedId;
        const isDouble = el.gateType === 'double';
        const span = isDouble ? 80 : 48;
        const half = span / 2;
        const leaf = isDouble ? half : span;
        const dir = el.flip ? -1 : 1;

        return (
            <g
                key={el.id}
                transform={`translate(${el.x}, ${el.y}) rotate(${el.rotation})`}
                onPointerDown={(e) => {
                    if (presentationMode) return;
                    if (activeTool === 'select') startElementDrag(e, el, 'move');
                    else {
                        e.stopPropagation();
                        setSelectedId(el.id);
                    }
                }}
                style={{ cursor: activeTool === 'select' && !presentationMode ? 'move' : 'pointer' }}
            >
                <rect x={-half - 16} y={-leaf - 16} width={span + 32} height={leaf * 2 + 32} fill="transparent" />
                {isSelected && (
                    <rect
                        data-selection-ui="true"
                        x={-half - 7} y={dir > 0 ? -13 : -leaf - 7}
                        width={span + 14} height={leaf + 26} rx={7}
                        fill="#10b981" fillOpacity={0.12} stroke="#10b981" strokeWidth={1.8} strokeDasharray="4 3"
                    />
                )}
                <line x1={-half + 2} y1={0} x2={half - 2} y2={0} stroke="#ffffff" strokeWidth={11} />
                <line x1={-half} y1={0} x2={half} y2={0} stroke="#94a3b8" strokeWidth={1.2} strokeDasharray="3 3" />
                <rect x={-half - 5} y={-5} width={10} height={10} rx={2} fill="#059669" stroke="#064e3b" strokeWidth={1.5} />
                <rect x={half - 5} y={-5} width={10} height={10} rx={2} fill="#059669" stroke="#064e3b" strokeWidth={1.5} />

                {isDouble ? (
                    <>
                        <line x1={-half} y1={0} x2={-half} y2={dir * leaf} stroke="#059669" strokeWidth={3.4} strokeLinecap="round" />
                        <path d={`M ${-half} ${dir * leaf} A ${leaf} ${leaf} 0 0 ${dir > 0 ? 0 : 1} 0 0`} fill="#10b981" fillOpacity={0.12} stroke="#059669" strokeWidth={1.6} strokeDasharray="4 3" />
                        <line x1={half} y1={0} x2={half} y2={dir * leaf} stroke="#059669" strokeWidth={3.4} strokeLinecap="round" />
                        <path d={`M ${half} ${dir * leaf} A ${leaf} ${leaf} 0 0 ${dir > 0 ? 1 : 0} 0 0`} fill="#10b981" fillOpacity={0.12} stroke="#059669" strokeWidth={1.6} strokeDasharray="4 3" />
                    </>
                ) : (
                    <>
                        <line x1={-half} y1={0} x2={-half} y2={dir * leaf} stroke="#059669" strokeWidth={3.4} strokeLinecap="round" />
                        <path d={`M ${-half} ${dir * leaf} A ${leaf} ${leaf} 0 0 ${dir > 0 ? 0 : 1} ${half} 0`} fill="#10b981" fillOpacity={0.14} stroke="#059669" strokeWidth={1.6} strokeDasharray="4 3" />
                    </>
                )}

                {/* Gate measurement pill is rendered in the top Anti-Collision Label Layer so it NEVER overlaps fence pills! */}
            </g>
        );
    };

    const renderStampElement = (el: StampElement) => {
        const isSelected = !presentationMode && el.id === selectedId;
        const sc = el.scale || 1;
        return (
            <g
                key={el.id}
                transform={`translate(${el.x}, ${el.y}) rotate(${el.rotation}) scale(${sc})`}
                onPointerDown={(e) => {
                    if (presentationMode) return;
                    if (activeTool === 'select') startElementDrag(e, el, 'move');
                    else {
                        e.stopPropagation();
                        setSelectedId(el.id);
                    }
                }}
                style={{ cursor: activeTool === 'select' && !presentationMode ? 'move' : 'pointer' }}
            >
                {el.stampType === 'tree' && (
                    <g>
                        <circle cx={0} cy={0} r={24} fill="#dcfce7" fillOpacity={0.85} stroke="#15803d" strokeWidth={2} strokeDasharray="6 3" />
                        <circle cx={0} cy={0} r={14} fill="#bbf7d0" fillOpacity={0.65} stroke="#16a34a" strokeWidth={1.2} />
                        <circle cx={0} cy={0} r={3.5} fill="#166534" />
                        <text x={0} y={34} textAnchor="middle" fontSize={9.5} fontWeight="800" fill="#166534" fontFamily="system-ui, sans-serif">
                            {el.label || 'TREE'}
                        </text>
                    </g>
                )}

                {el.stampType === 'street' && (
                    <g>
                        <rect x={-95} y={-16} width={190} height={32} rx={6} fill="#334155" fillOpacity={0.9} />
                        <line x1={-82} y1={0} x2={-38} y2={0} stroke="#facc15" strokeWidth={2} strokeDasharray="8 6" />
                        <line x1={38} y1={0} x2={82} y2={0} stroke="#facc15" strokeWidth={2} strokeDasharray="8 6" />
                        <text x={0} y={4} textAnchor="middle" fontSize={11} fontWeight="900" letterSpacing="0.12em" fill="#ffffff" fontFamily="system-ui, sans-serif">
                            {el.label || 'STREET'}
                        </text>
                    </g>
                )}

                {el.stampType === 'ac' && (
                    <g>
                        <rect x={-18} y={-18} width={36} height={36} rx={5} fill="#e0f2fe" stroke="#0369a1" strokeWidth={2} />
                        <circle cx={0} cy={0} r={11} fill="none" stroke="#0284c7" strokeWidth={1.5} strokeDasharray="4 2" />
                        <text x={0} y={3.5} textAnchor="middle" fontSize={9.5} fontWeight="900" fill="#0369a1" fontFamily="system-ui, sans-serif">
                            {el.label || 'A/C'}
                        </text>
                    </g>
                )}

                {el.stampType === 'utility' && (
                    <g>
                        <polygon points="0,-20 20,0 0,20 -20,0" fill="#fef3c7" stroke="#d97706" strokeWidth={2} />
                        <text x={0} y={3.5} textAnchor="middle" fontSize={8.5} fontWeight="900" fill="#92400e" fontFamily="system-ui, sans-serif">
                            {el.label || 'UTIL'}
                        </text>
                    </g>
                )}

                {el.stampType === 'slope' && (
                    <g>
                        <line x1={-36} y1={0} x2={26} y2={0} stroke="#be123c" strokeWidth={3} strokeLinecap="round" />
                        <polygon points="36,0 20,-8 20,8" fill="#be123c" />
                        <text x={-4} y={-9} textAnchor="middle" fontSize={9.5} fontWeight="900" fill="#be123c" fontFamily="system-ui, sans-serif">
                            {el.label || 'SLOPE'}
                        </text>
                    </g>
                )}

                {el.stampType === 'propline' && (
                    <g>
                        <line x1={-85} y1={0} x2={85} y2={0} stroke="#2563eb" strokeWidth={2} strokeDasharray="12 4 3 4" />
                        <rect x={-34} y={-10} width={68} height={20} rx={5} fill="#eff6ff" stroke="#2563eb" strokeWidth={1.2} />
                        <text x={0} y={3.5} textAnchor="middle" fontSize={8.5} fontWeight="900" fill="#1d4ed8" fontFamily="system-ui, sans-serif">
                            {el.label || 'PROP. LINE'}
                        </text>
                    </g>
                )}

                {isSelected && (
                    <circle data-selection-ui="true" cx={0} cy={0} r={30} fill="none" stroke="#10b981" strokeWidth={1.8} strokeDasharray="4 3" />
                )}
            </g>
        );
    };

    const renderTextElement = (el: TextElement) => {
        const isSelected = !presentationMode && el.id === selectedId;
        const approxW = Math.max(48, el.text.length * (el.fontSize * 0.64) + 20);
        const approxH = el.fontSize + 14;

        return (
            <g
                key={el.id}
                transform={`translate(${el.x}, ${el.y})`}
                onPointerDown={(e) => {
                    if (presentationMode) return;
                    if (activeTool === 'select') startElementDrag(e, el, 'move');
                    else {
                        e.stopPropagation();
                        setSelectedId(el.id);
                    }
                }}
                style={{ cursor: activeTool === 'select' && !presentationMode ? 'move' : 'pointer' }}
            >
                {(el.hasBadge || isSelected) && (
                    <rect
                        x={-approxW / 2} y={-approxH / 2} width={approxW} height={approxH} rx={7}
                        fill={el.hasBadge ? '#ffffff' : 'transparent'}
                        stroke={isSelected ? '#10b981' : (el.hasBadge ? el.color : 'transparent')}
                        strokeWidth={isSelected ? 2.2 : 1.5}
                        strokeDasharray={!el.hasBadge && isSelected ? '4 3' : undefined}
                    />
                )}
                <text x={0} y={el.fontSize * 0.35} textAnchor="middle" fontSize={el.fontSize} fontWeight="800" fontFamily="system-ui, -apple-system, sans-serif" fill={el.color}>
                    {el.text || 'Label'}
                </text>
            </g>
        );
    };

    const renderFreehandElement = (el: FreehandElement, isDraft = false) => {
        if (el.points.length < 2) return null;
        const isSelected = !isDraft && !presentationMode && el.id === selectedId;
        const d = pointsToSmoothPath(el.points);
        return (
            <g
                key={el.id}
                onPointerDown={(e) => !isDraft && !presentationMode && startElementDrag(e, el, 'move')}
                style={{ cursor: activeTool === 'select' && !presentationMode ? 'move' : 'crosshair' }}
            >
                <path d={d} fill="none" stroke="transparent" strokeWidth={18} />
                {isSelected && (
                    <path data-selection-ui="true" d={d} fill="none" stroke="#10b981" strokeWidth={el.strokeWidth + 7} strokeOpacity={0.28} strokeLinecap="round" strokeLinejoin="round" />
                )}
                <path d={d} fill="none" stroke={el.color} strokeWidth={el.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
            </g>
        );
    };

    const orderedElements = [
        ...elements.filter(e => e.kind === 'box'),
        ...elements.filter(e => e.kind === 'stamp'),
        ...elements.filter(e => e.kind === 'freehand'),
        ...elements.filter(e => e.kind === 'fence'),
        ...elements.filter(e => e.kind === 'gate'),
        ...elements.filter(e => e.kind === 'text')
    ];

    const totalNewBuildDisplay = Math.round((summary.newBuildLF + summary.demoAndBuildLF) * 10) / 10;

    return createPortal(
        <div
            className="fixed inset-0 bg-[#0b1220] z-[9999] flex flex-col select-none overflow-hidden"
            style={{
                height: '100dvh',
                width: '100vw',
                WebkitUserSelect: 'none',
                WebkitTouchCallout: 'none',
                paddingTop: 'env(safe-area-inset-top)',
                paddingBottom: 'env(safe-area-inset-bottom)'
            }}
        >
            {/* Hidden file input for Satellite / Aerial Property Photo Underlay */}
            <input
                ref={bgFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleBgImageUpload}
            />

            {/* ── ULTRA-SLEEK TOP STUDIO HEADER ── */}
            <div className="bg-[#071122]/95 backdrop-blur-xl text-white px-3 md:px-5 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/35 shrink-0 z-30">
                <div className="flex items-center gap-2.5 min-w-0">
                    <div className="bg-gradient-to-br from-emerald-500/30 to-teal-500/20 border border-emerald-400/40 p-2 rounded-2xl text-emerald-400 shrink-0 shadow-inner">
                        <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-2">
                            <h3 className="font-black text-xs md:text-sm uppercase tracking-wider truncate">
                                Fencing CAD Studio
                            </h3>
                            <span className="hidden sm:inline-flex items-center gap-1 bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 text-[9px] font-black px-2 py-0.5 rounded-full uppercase">
                                <Sparkles className="w-2.5 h-2.5" /> Pro
                            </span>
                            {pencilDetected && (
                                <span className="hidden md:inline-flex items-center gap-1 bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 text-[9px] font-black px-2 py-0.5 rounded-full uppercase">
                                    <PenLine className="w-2.5 h-2.5" /> Apple Pencil
                                </span>
                            )}
                        </div>
                        <p className="text-[10px] md:text-[11px] text-slate-400 font-medium truncate">
                            {clientName || 'New Fencing Lead'}{projectAddress ? ` • ${projectAddress}` : ''}
                        </p>
                    </div>
                </div>

                {/* Live Dual-Status Takeoff Pill */}
                <div className="flex flex-wrap items-center gap-2 bg-slate-900/90 border border-slate-700/80 px-3 py-1.5 rounded-2xl text-[11px] shadow-inner">
                    <div className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        <span className="text-slate-400 font-bold uppercase text-[9px]">Build:</span>
                        <span className="text-emerald-400 font-black tabular-nums">{totalNewBuildDisplay} LF</span>
                    </div>
                    <span className="text-slate-700">|</span>
                    <div className="flex items-center gap-1">
                        <span className="w-2 h-2 rounded-full bg-red-500" />
                        <span className="text-slate-400 font-bold uppercase text-[9px]">Demo:</span>
                        <span className="text-rose-400 font-black tabular-nums">{summary.totalDemoLF} LF</span>
                    </div>
                    {summary.demoAndBuildLF > 0 && (
                        <>
                            <span className="text-slate-700">|</span>
                            <div className="flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-purple-400" />
                                <span className="text-purple-300 font-black tabular-nums">{summary.demoAndBuildLF} LF Replace</span>
                            </div>
                        </>
                    )}
                    <span className="text-slate-700">|</span>
                    <div className="flex items-center gap-1">
                        <span className="text-slate-400 font-bold uppercase text-[9px]">Gates:</span>
                        <span className="text-white font-black tabular-nums">{summary.singleGates}S / {summary.doubleGates}D</span>
                    </div>
                    <span className="text-slate-700">|</span>
                    <button
                        type="button"
                        onClick={() => setShowTakeoffModal(true)}
                        className="flex items-center gap-1 bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 px-2 py-0.5 rounded-lg text-emerald-300 font-black tabular-nums transition-all active:scale-95"
                        title="View Full Material List (Panels, Posts, Concrete, Pickets) & Total Estimate"
                    >
                        <Package className="w-3 h-3" />
                        <span>EST: ${takeoff.grandTotal.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</span>
                    </button>
                </div>

                {/* Top Right Actions */}
                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => {
                            setDraftRates({ ...fenceRates });
                            setRatesSaveMsg(null);
                            setShowPricingModal(true);
                        }}
                        className="bg-amber-500/15 hover:bg-amber-500/25 active:scale-95 text-amber-300 px-3 py-2 rounded-xl text-[11px] font-black flex items-center gap-1 border border-amber-400/35 min-h-[38px]"
                        title="Edit Fence Prices (Synced with AI Estimator)"
                    >
                        <DollarSign className="w-3.5 h-3.5 text-amber-400" />
                        <span className="hidden sm:inline">Prices</span>
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setPresentationMode(p => !p);
                            setSelectedId(null);
                        }}
                        className={`px-3 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition-all active:scale-95 min-h-[38px] ${
                            presentationMode
                                ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-black'
                                : 'bg-slate-800/90 hover:bg-slate-700 text-slate-200 border-slate-700'
                        }`}
                        title="Toggle Clean Client Presentation View"
                    >
                        {presentationMode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5 text-emerald-400" />}
                        <span className="hidden md:inline">{presentationMode ? 'Edit Mode' : 'Client View'}</span>
                    </button>
                    <button
                        type="button"
                        onClick={handleDownloadPng}
                        className="bg-slate-800/90 hover:bg-slate-700 active:scale-95 text-slate-200 px-3 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1 border border-slate-700 min-h-[38px]"
                        title="Download PNG"
                    >
                        <Download className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="hidden sm:inline">PNG</span>
                    </button>
                    <button
                        type="button"
                        onClick={handleDownloadPdf}
                        className="bg-slate-800/90 hover:bg-slate-700 active:scale-95 text-slate-200 px-3 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1 border border-slate-700 min-h-[38px]"
                        title="Export Architectural PDF"
                    >
                        <FileText className="w-3.5 h-3.5 text-cyan-400" />
                        <span className="hidden sm:inline">PDF</span>
                    </button>
                    {onCreateProposal && (
                        <button
                            type="button"
                            onClick={handleCreateProposalFromSketch}
                            disabled={isSaving || !elements.some(e => e.kind === 'fence' || e.kind === 'gate')}
                            className="bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-45 disabled:cursor-not-allowed active:scale-95 text-white px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-cyan-500/25 min-h-[38px]"
                            title="Save sketch & convert measurements + prices into a formal Fencing Proposal"
                        >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Create Proposal</span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={handleSaveSketch}
                        disabled={isSaving}
                        className="bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 disabled:opacity-60 active:scale-95 text-slate-950 px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-emerald-500/25 min-h-[38px]"
                    >
                        <Save className="w-4 h-4" /> {isSaving ? 'Saving...' : 'Save'}
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 hover:bg-white/10 active:scale-95 rounded-xl text-slate-400 hover:text-white min-h-[38px] min-w-[38px] flex items-center justify-center"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>
            </div>

            {/* ── FULL-BLEED CANVAS WORKSPACE WITH FLOATING APPLE-PRO DOCKS ── */}
            <div
                onWheel={handleWheel}
                className="flex-1 bg-gradient-to-br from-slate-200 via-slate-100 to-slate-200 overflow-hidden relative flex items-center justify-center touch-none"
                style={{ touchAction: 'none' }}
            >
                {/* ── FLOATING TOP-CENTER CONTEXTUAL INSPECTOR / TOOL OPTIONS BAR ── */}
                {!presentationMode && (
                    <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 max-w-[94vw] md:max-w-[calc(100vw-110px)]">
                        <div className="bg-white/95 backdrop-blur-xl border border-slate-200/90 rounded-2xl shadow-lg shadow-slate-900/10 px-3 py-2 flex flex-wrap items-center justify-center gap-2">
                            {/* DRAWING MODE OPTIONS (When nothing selected) */}
                            {!selectedElement && activeTool === 'fence' && (
                                <>
                                    <div className="flex items-center bg-slate-100/90 p-1 rounded-xl border border-slate-200/80 gap-1">
                                        <button
                                            type="button"
                                            onClick={() => setActiveWorkMode('new')}
                                            className={`px-3 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1.5 transition-all active:scale-95 ${
                                                activeWorkMode === 'new' ? 'bg-emerald-600 text-white shadow' : 'text-slate-600 hover:bg-white'
                                            }`}
                                        >
                                            <span className="w-2 h-2 rounded-full bg-emerald-300" /> New Build
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setActiveWorkMode('demo')}
                                            className={`px-3 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1.5 transition-all active:scale-95 ${
                                                activeWorkMode === 'demo' ? 'bg-red-600 text-white shadow' : 'text-rose-700 hover:bg-rose-50'
                                            }`}
                                        >
                                            <Hammer className="w-3.5 h-3.5" /> Demo Only
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setActiveWorkMode('demo_and_build')}
                                            className={`px-3 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1.5 transition-all active:scale-95 ${
                                                activeWorkMode === 'demo_and_build'
                                                    ? 'bg-gradient-to-r from-purple-600 to-fuchsia-600 text-white shadow'
                                                    : 'text-purple-700 hover:bg-purple-50'
                                            }`}
                                        >
                                            <RefreshCw className="w-3.5 h-3.5" /> Demo + Build
                                        </button>
                                    </div>

                                    {activeWorkMode !== 'demo' && (
                                        <>
                                            <div className="flex items-center gap-1">
                                                {(Object.keys(MATERIAL_STYLES) as Exclude<FenceStyle, 'demo'>[]).map(mat => (
                                                    <button
                                                        key={mat}
                                                        type="button"
                                                        onClick={() => setActiveMaterial(mat)}
                                                        className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 border transition-all active:scale-95 ${
                                                            activeMaterial === mat
                                                                ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                                                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                                        }`}
                                                    >
                                                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: MATERIAL_STYLES[mat].color }} />
                                                        {MATERIAL_STYLES[mat].name}
                                                    </button>
                                                ))}
                                            </div>

                                            {/* Fence Height Selector (4ft / 6ft / 8ft) */}
                                            <div className="flex items-center bg-slate-100/90 p-0.5 rounded-xl border border-slate-200/80 gap-0.5">
                                                <Ruler className="w-3 h-3 text-slate-400 mx-1" />
                                                {(['4ft', '6ft', '8ft'] as FenceHeight[]).map(h => (
                                                    <button
                                                        key={h}
                                                        type="button"
                                                        onClick={() => setActiveHeight(h)}
                                                        className={`px-2 py-1 rounded-lg text-[11px] font-black transition-all active:scale-95 ${
                                                            activeHeight === h
                                                                ? 'bg-teal-600 text-white shadow-sm'
                                                                : 'text-slate-600 hover:bg-white'
                                                        }`}
                                                    >
                                                        {h}
                                                    </button>
                                                ))}
                                            </div>
                                        </>
                                    )}
                                </>
                            )}

                            {!selectedElement && activeTool === 'box' && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {(Object.keys(BOX_PRESETS) as BoxPreset[]).map(pr => (
                                        <button
                                            key={pr}
                                            type="button"
                                            onClick={() => setActiveBoxPreset(pr)}
                                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 border transition-all active:scale-95 ${
                                                activeBoxPreset === pr
                                                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                            }`}
                                        >
                                            <span className="w-3 h-3 rounded-sm border" style={{ backgroundColor: BOX_PRESETS[pr].fill, borderColor: BOX_PRESETS[pr].stroke }} />
                                            {BOX_PRESETS[pr].label}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {!selectedElement && activeTool === 'stamp' && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {(Object.keys(STAMP_PRESETS) as StampType[]).map(st => (
                                        <button
                                            key={st}
                                            type="button"
                                            onClick={() => setActiveStampType(st)}
                                            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 border transition-all active:scale-95 ${
                                                activeStampType === st
                                                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                            }`}
                                        >
                                            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: STAMP_PRESETS[st].color }} />
                                            {STAMP_PRESETS[st].name}
                                        </button>
                                    ))}
                                </div>
                            )}

                            {!selectedElement && (activeTool === 'gate_single' || activeTool === 'gate_double') && (
                                <div className="text-xs text-emerald-700 font-extrabold flex items-center gap-2 px-2">
                                    <Plus className="w-4 h-4" />
                                    Tap any fence line to auto-align & place a {activeTool === 'gate_double' ? 'Double Gate (10ft)' : 'Single Gate (4ft)'}
                                </div>
                            )}

                            {!selectedElement && (activeTool === 'text' || activeTool === 'freehand') && (
                                <div className="flex items-center gap-2 px-1">
                                    <span className="text-[10px] font-black uppercase text-slate-400">Color:</span>
                                    {TEXT_COLORS.map(c => (
                                        <button
                                            key={c.value}
                                            type="button"
                                            onClick={() => setActiveTextColor(c.value)}
                                            className={`w-7 h-7 rounded-full border-2 transition-transform active:scale-90 ${activeTextColor === c.value ? 'scale-110 border-emerald-500 ring-2 ring-emerald-200' : 'border-slate-200'}`}
                                            style={{ backgroundColor: c.value }}
                                            title={c.name}
                                        />
                                    ))}
                                </div>
                            )}

                            {!selectedElement && (activeTool === 'select' || activeTool === 'pan') && (
                                <div className="text-[11px] text-slate-600 font-semibold px-2">
                                    {activeTool === 'pan'
                                        ? 'Drag to move blueprint • Pinch with 2 fingers to zoom'
                                        : 'Tap any fence pill, box, gate, or stamp to edit in place'}
                                </div>
                            )}

                            {/* ── SELECTED ELEMENT QUICK-EDIT INSPECTOR ── */}
                            {selectedElement && (
                                <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                                    {selectedElement.kind === 'fence' && (() => {
                                        const curMode = resolveWorkMode(selectedElement);
                                        const curVal = parseFloat(selectedElement.lengthFt) || 0;
                                        return (
                                            <>
                                                {/* 1-Tap New / Demo / Demo+Build Switch */}
                                                <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 gap-0.5">
                                                    {(['new', 'demo', 'demo_and_build'] as FenceWorkMode[]).map(m => (
                                                        <button
                                                            key={m}
                                                            type="button"
                                                            onClick={() => updateElement(selectedElement.id, el => {
                                                                if (el.kind !== 'fence') return el;
                                                                return {
                                                                    ...el,
                                                                    workMode: m,
                                                                    style: m === 'demo' ? 'demo' : (el.style === 'demo' ? activeMaterial : el.style)
                                                                };
                                                            }, true)}
                                                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black transition-all active:scale-95 ${
                                                                curMode === m
                                                                    ? m === 'demo' ? 'bg-red-600 text-white shadow'
                                                                        : m === 'demo_and_build' ? 'bg-purple-600 text-white shadow'
                                                                            : 'bg-emerald-600 text-white shadow'
                                                                    : 'text-slate-600 hover:bg-white'
                                                            }`}
                                                        >
                                                            {WORK_MODE_META[m].label}
                                                        </button>
                                                    ))}
                                                </div>

                                                {/* Precision Footage Stepper (-5, -1, [input], +1, +5) */}
                                                <div className="flex items-center gap-1 bg-emerald-50/80 border border-emerald-300 rounded-xl px-1.5 py-0.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, lengthFt: String(Math.max(1, curVal - 5)) } : el, true)}
                                                        className="px-1.5 h-7 rounded-lg bg-white hover:bg-emerald-100 text-slate-600 font-black text-[10px] border border-emerald-200 active:scale-90"
                                                    >
                                                        −5
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, lengthFt: String(Math.max(1, curVal - 1)) } : el, true)}
                                                        className="w-7 h-7 rounded-lg bg-white hover:bg-emerald-100 text-slate-800 font-black text-sm border border-emerald-200 active:scale-90"
                                                    >
                                                        −
                                                    </button>
                                                    <input
                                                        ref={lengthInputRef}
                                                        type="text"
                                                        inputMode="decimal"
                                                        value={selectedElement.lengthFt}
                                                        onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, lengthFt: e.target.value.replace(/[^0-9.]/g, '') } : el, true)}
                                                        className="w-12 bg-transparent text-center text-xs font-black text-slate-900 outline-none"
                                                        placeholder="LF"
                                                    />
                                                    <span className="text-[10px] font-black text-emerald-700">LF</span>
                                                    <button
                                                        type="button"
                                                        onClick={() => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, lengthFt: String(curVal + 1) } : el, true)}
                                                        className="w-7 h-7 rounded-lg bg-white hover:bg-emerald-100 text-slate-800 font-black text-sm border border-emerald-200 active:scale-90"
                                                    >
                                                        +
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, lengthFt: String(curVal + 5) } : el, true)}
                                                        className="px-1.5 h-7 rounded-lg bg-white hover:bg-emerald-100 text-slate-600 font-black text-[10px] border border-emerald-200 active:scale-90"
                                                    >
                                                        +5
                                                    </button>
                                                </div>

                                                {curMode !== 'demo' && (
                                                    <>
                                                        <select
                                                            value={selectedElement.style === 'demo' ? 'wood' : selectedElement.style}
                                                            onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, style: e.target.value as FenceStyle } : el, true)}
                                                            className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 text-xs font-extrabold text-slate-700 outline-none"
                                                        >
                                                            {(Object.keys(MATERIAL_STYLES) as Exclude<FenceStyle, 'demo'>[]).map(st => (
                                                                <option key={st} value={st}>{MATERIAL_STYLES[st].name}</option>
                                                            ))}
                                                        </select>

                                                        {/* Selected Fence Height Switch (4ft / 6ft / 8ft) */}
                                                        <div className="flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200 gap-0.5">
                                                            {(['4ft', '6ft', '8ft'] as FenceHeight[]).map(h => (
                                                                <button
                                                                    key={h}
                                                                    type="button"
                                                                    onClick={() => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, heightFt: h } : el, true)}
                                                                    className={`px-2 py-1 rounded-lg text-[10px] font-black transition-all active:scale-95 ${
                                                                        (selectedElement.heightFt || '6ft') === h
                                                                            ? 'bg-teal-600 text-white shadow'
                                                                            : 'text-slate-600 hover:bg-white'
                                                                    }`}
                                                                >
                                                                    {h}
                                                                </button>
                                                            ))}
                                                        </div>
                                                    </>
                                                )}

                                                <button
                                                    type="button"
                                                    onClick={() => handleSplitFenceLine(selectedElement)}
                                                    className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-black flex items-center gap-1 active:scale-95"
                                                >
                                                    <Scissors className="w-3.5 h-3.5" /> Split
                                                </button>

                                                <input
                                                    type="text"
                                                    value={selectedElement.label || ''}
                                                    onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, label: e.target.value } : el, true)}
                                                    className="w-24 bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 text-xs font-bold text-slate-700 outline-none"
                                                    placeholder="Note..."
                                                />
                                            </>
                                        );
                                    })()}

                                    {selectedElement.kind === 'box' && (
                                        <>
                                            <input
                                                type="text"
                                                value={selectedElement.label}
                                                onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'box' ? { ...el, label: e.target.value } : el, true)}
                                                className="w-32 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-extrabold text-slate-800 outline-none"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => updateElement(selectedElement.id, el => el.kind === 'box' ? { ...el, width: el.height, height: el.width } : el, true)}
                                                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold flex items-center gap-1 border border-slate-200 active:scale-95"
                                                title="Swap Width & Height (Rotate 90°)"
                                            >
                                                <RotateCw className="w-3.5 h-3.5" /> 90°
                                            </button>
                                            {(Object.keys(BOX_PRESETS) as BoxPreset[]).slice(0, 5).map(pr => (
                                                <button
                                                    key={pr}
                                                    type="button"
                                                    onClick={() => updateElement(selectedElement.id, el => el.kind === 'box' ? {
                                                        ...el, preset: pr, label: BOX_PRESETS[pr].label,
                                                        fillColor: BOX_PRESETS[pr].fill, strokeColor: BOX_PRESETS[pr].stroke
                                                    } : el, true)}
                                                    className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${selectedElement.preset === pr ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-600 border-slate-200'}`}
                                                >
                                                    {BOX_PRESETS[pr].label}
                                                </button>
                                            ))}
                                        </>
                                    )}

                                    {selectedElement.kind === 'gate' && (
                                        <>
                                            <div className="flex items-center gap-1">
                                                {['3', '4', '5', '6', '8', '10', '12'].map(w => (
                                                    <button
                                                        key={w}
                                                        type="button"
                                                        onClick={() => updateElement(selectedElement.id, el => el.kind === 'gate' ? { ...el, widthFt: w } : el, true)}
                                                        className={`px-2 py-1 rounded-lg text-[11px] font-black border active:scale-90 ${selectedElement.widthFt === w ? 'bg-emerald-600 text-white border-emerald-700' : 'bg-slate-50 text-slate-600 border-slate-200'}`}
                                                    >
                                                        {w}'
                                                    </button>
                                                ))}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => updateElement(selectedElement.id, el => el.kind === 'gate' ? { ...el, rotation: (el.rotation + 45) % 360 } : el, true)}
                                                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold flex items-center gap-1 border border-slate-200 active:scale-95"
                                            >
                                                <RotateCw className="w-3.5 h-3.5" /> +45°
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => updateElement(selectedElement.id, el => el.kind === 'gate' ? { ...el, flip: !el.flip } : el, true)}
                                                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold flex items-center gap-1 border border-slate-200 active:scale-95"
                                            >
                                                <FlipHorizontal className="w-3.5 h-3.5" /> Flip
                                            </button>
                                        </>
                                    )}

                                    {selectedElement.kind === 'stamp' && (
                                        <>
                                            <input
                                                type="text"
                                                value={selectedElement.label || ''}
                                                onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'stamp' ? { ...el, label: e.target.value } : el, true)}
                                                className="w-32 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-extrabold text-slate-800 outline-none"
                                                placeholder="Label..."
                                            />
                                            <button
                                                type="button"
                                                onClick={() => updateElement(selectedElement.id, el => el.kind === 'stamp' ? { ...el, rotation: (el.rotation + 45) % 360 } : el, true)}
                                                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold flex items-center gap-1 border border-slate-200 active:scale-95"
                                            >
                                                <RotateCw className="w-3.5 h-3.5" /> Rotate
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => updateElement(selectedElement.id, el => el.kind === 'stamp' ? { ...el, scale: Math.max(0.6, Math.round(((el.scale || 1) - 0.2) * 10) / 10) } : el, true)}
                                                className="px-2 py-1.5 bg-slate-100 rounded-xl font-black border border-slate-200"
                                            >
                                                −
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => updateElement(selectedElement.id, el => el.kind === 'stamp' ? { ...el, scale: Math.min(2, Math.round(((el.scale || 1) + 0.2) * 10) / 10) } : el, true)}
                                                className="px-2 py-1.5 bg-slate-100 rounded-xl font-black border border-slate-200"
                                            >
                                                +
                                            </button>
                                        </>
                                    )}

                                    {selectedElement.kind === 'text' && (
                                        <>
                                            <input
                                                ref={textInputRef}
                                                type="text"
                                                value={selectedElement.text}
                                                onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'text' ? { ...el, text: e.target.value } : el, true)}
                                                className="w-40 bg-emerald-50 border-2 border-emerald-400 rounded-xl px-2.5 py-1.5 text-xs font-black text-slate-800 outline-none"
                                            />
                                            {TEXT_COLORS.map(c => (
                                                <button
                                                    key={c.value}
                                                    type="button"
                                                    onClick={() => updateElement(selectedElement.id, el => el.kind === 'text' ? { ...el, color: c.value } : el, true)}
                                                    className={`w-6 h-6 rounded-full border-2 ${selectedElement.color === c.value ? 'border-emerald-500 scale-110' : 'border-slate-200'}`}
                                                    style={{ backgroundColor: c.value }}
                                                />
                                            ))}
                                            <select
                                                value={selectedElement.fontSize}
                                                onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'text' ? { ...el, fontSize: Number(e.target.value) } : el, true)}
                                                className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1.5 text-xs font-bold text-slate-700"
                                            >
                                                <option value={12}>S</option>
                                                <option value={15}>M</option>
                                                <option value={20}>L</option>
                                                <option value={26}>XL</option>
                                            </select>
                                        </>
                                    )}

                                    {/* Universal Duplicate, Done, Delete */}
                                    <div className="flex items-center gap-1 border-l border-slate-200 pl-2">
                                        <button
                                            type="button"
                                            onClick={() => handleDuplicateElement(selectedElement)}
                                            className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 active:scale-95"
                                            title="Duplicate"
                                        >
                                            <Copy className="w-3.5 h-3.5" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setSelectedId(null)}
                                            className="px-2.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-black flex items-center gap-1 active:scale-95"
                                        >
                                            <Check className="w-3.5 h-3.5" /> Done
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                pushHistory(elements.filter(e => e.id !== selectedElement.id));
                                                setSelectedId(null);
                                            }}
                                            className="p-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 active:scale-95"
                                            title="Delete"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Quick-Tap Footage Preset Strip when a Fence Line is Selected (Super Fast on iPad!) */}
                        {selectedElement?.kind === 'fence' && (
                            <div className="mt-1.5 flex items-center justify-center gap-1">
                                <div className="bg-slate-900/85 backdrop-blur-md text-white px-2.5 py-1 rounded-full shadow-lg border border-slate-700/80 flex items-center gap-1 text-[10px]">
                                    <span className="text-slate-400 font-bold uppercase mr-1">Quick LF:</span>
                                    {activeScaleCfg.quickFootages.map(ft => (
                                        <button
                                            key={ft}
                                            type="button"
                                            onClick={() => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, lengthFt: ft } : el, true)}
                                            className={`px-2 py-0.5 rounded-full font-black transition-all active:scale-90 ${
                                                selectedElement.lengthFt === ft ? 'bg-emerald-500 text-slate-950' : 'hover:bg-white/15 text-slate-200'
                                            }`}
                                        >
                                            {ft}'
                                        </button>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* ── FLOATING GLASSMORPHIC LEFT TOOL CAPSULE (FITS IPAD PRO WITH ZERO SCROLL!) ── */}
                {!presentationMode && (
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 z-30 bg-white/95 backdrop-blur-xl border border-slate-200/90 rounded-3xl shadow-xl shadow-slate-900/12 p-1.5 flex flex-col gap-1">
                        {[
                            { id: 'select' as ToolType, icon: MousePointer2, label: 'Select' },
                            { id: 'pan' as ToolType, icon: Hand, label: 'Pan' },
                            { id: 'fence' as ToolType, icon: Minus, label: 'Fence' },
                            { id: 'box' as ToolType, icon: Square, label: 'House' },
                            { id: 'gate_single' as ToolType, icon: DoorOpen, label: '1x Gate' },
                            { id: 'gate_double' as ToolType, icon: Columns2, label: '2x Gate' },
                            { id: 'stamp' as ToolType, icon: Trees, label: 'Objects' },
                            { id: 'text' as ToolType, icon: Type, label: 'Text' },
                            { id: 'freehand' as ToolType, icon: Pencil, label: 'Draw' }
                        ].map(tool => {
                            const Icon = tool.icon;
                            const active = activeTool === tool.id;
                            return (
                                <button
                                    key={tool.id}
                                    type="button"
                                    onClick={() => {
                                        setActiveTool(tool.id);
                                        if (tool.id !== 'fence') setLastChainPoint(null);
                                        if (tool.id !== 'select') setSelectedId(null);
                                    }}
                                    className={`w-[58px] h-[50px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-extrabold transition-all active:scale-90 ${
                                        active
                                            ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                                            : 'text-slate-600 hover:bg-slate-100'
                                    }`}
                                >
                                    <Icon className="w-4 h-4" />
                                    <span className="leading-none">{tool.label}</span>
                                </button>
                            );
                        })}
                    </div>
                )}

                {/* ── ZOOMABLE / PANNABLE ARCHITECTURAL BLUEPRINT SHEET ── */}
                <div
                    className="w-full h-full flex items-center justify-center p-2 md:p-4"
                    style={{
                        transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                        transformOrigin: 'center center',
                        transition: dragState?.mode === 'pan' || pinchStartRef.current ? 'none' : 'transform 75ms ease-out'
                    }}
                >
                    <div className="w-full h-full max-w-[1280px] max-h-[800px] aspect-[1280/800] bg-white rounded-2xl shadow-2xl border border-slate-300/90 overflow-hidden">
                        <svg
                            ref={svgRef}
                            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
                            className="w-full h-full select-none touch-none block"
                            style={{
                                cursor: presentationMode ? 'default' : activeTool === 'pan' ? 'grab' : activeTool === 'select' ? 'default' : 'crosshair',
                                touchAction: 'none'
                            }}
                            onPointerDown={handleCanvasPointerDown}
                            onPointerMove={handleCanvasPointerMove}
                            onPointerUp={handleCanvasPointerUp}
                            onPointerCancel={handleCanvasPointerUp}
                            onPointerLeave={() => setHoverPoint(null)}
                        >
                            <defs>
                                <pattern id="minorGridStudio" width={GRID_SIZE} height={GRID_SIZE} patternUnits="userSpaceOnUse">
                                    <path d={`M ${GRID_SIZE} 0 L 0 0 0 ${GRID_SIZE}`} fill="none" stroke="#e2e8f0" strokeWidth="0.7" />
                                </pattern>
                                <pattern id="majorGridStudio" width={GRID_SIZE * 5} height={GRID_SIZE * 5} patternUnits="userSpaceOnUse">
                                    <rect width={GRID_SIZE * 5} height={GRID_SIZE * 5} fill="url(#minorGridStudio)" />
                                    <path d={`M ${GRID_SIZE * 5} 0 L 0 0 0 ${GRID_SIZE * 5}`} fill="none" stroke="#cbd5e1" strokeWidth="1.2" />
                                </pattern>
                            </defs>

                            {/* White Paper Base */}
                            <rect data-canvas-bg="true" width={CANVAS_W} height={CANVAS_H} fill="#ffffff" />

                            {/* Optional Satellite / Property Photo Underlay */}
                            {bgImage && (
                                <image
                                    href={bgImage.dataUrl}
                                    x={(CANVAS_W * (1 - bgImage.scale)) / 2}
                                    y={(CANVAS_H * (1 - bgImage.scale)) / 2}
                                    width={CANVAS_W * bgImage.scale}
                                    height={CANVAS_H * bgImage.scale}
                                    opacity={bgImage.opacity}
                                    preserveAspectRatio="xMidYMid meet"
                                    pointerEvents="none"
                                />
                            )}

                            {/* Blueprint Grid Overlay */}
                            {showGrid && (
                                <rect
                                    data-canvas-bg="true"
                                    width={CANVAS_W}
                                    height={CANVAS_H}
                                    fill="url(#majorGridStudio)"
                                    opacity={bgImage ? 0.55 : 1}
                                />
                            )}

                            {/* Architectural Outer Frame */}
                            <rect
                                data-canvas-bg="true"
                                x={10} y={10} width={CANVAS_W - 20} height={CANVAS_H - 20}
                                fill="none" stroke="#94a3b8" strokeWidth={1.3} rx={6} pointerEvents="none"
                            />

                            {/* Compass Rose */}
                            <g transform={`translate(${CANVAS_W - 46}, 46)`} pointerEvents="none" opacity={0.85}>
                                <circle cx={0} cy={0} r={19} fill="#ffffff" fillOpacity={0.92} stroke="#94a3b8" strokeWidth={1.2} />
                                <polygon points="0,-13 4.5,2 0,-1 -4.5,2" fill="#0f172a" />
                                <polygon points="0,13 4.5,-2 0,1 -4.5,-2" fill="#cbd5e1" />
                                <text x={0} y={-22} textAnchor="middle" fontSize={9.5} fontWeight="900" fill="#0f172a" fontFamily="system-ui, sans-serif">N</text>
                            </g>

                            {/* Scale Legend */}
                            <g transform={`translate(24, ${CANVAS_H - 22})`} pointerEvents="none" opacity={0.92}>
                                <rect x={0} y={-15} width={388} height={22} rx={6} fill="#ffffff" fillOpacity={0.94} stroke="#e2e8f0" />
                                <text x={10} y={-1} fontSize={9.2} fontWeight="800" fill="#475569" fontFamily="system-ui, sans-serif">
                                    COASTAL VA FENCING • Scale {activeScaleCfg.label} (1 Grid = {activeScaleCfg.gridFt}' • Square = {activeScaleCfg.squareFt}' • Sheet = {activeScaleCfg.sheetW}'×{activeScaleCfg.sheetH}')
                                </text>
                            </g>

                            {/* Material + Demo Dual-Color Legend */}
                            <g transform={`translate(${CANVAS_W - 600}, ${CANVAS_H - 22})`} pointerEvents="none" opacity={0.95}>
                                <rect x={0} y={-15} width={578} height={22} rx={6} fill="#ffffff" fillOpacity={0.95} stroke="#e2e8f0" />
                                {(Object.keys(MATERIAL_STYLES) as Exclude<FenceStyle, 'demo'>[]).map((st, idx) => (
                                    <g key={st} transform={`translate(${12 + idx * 67}, -4)`}>
                                        <line x1={0} y1={0} x2={14} y2={0} stroke={MATERIAL_STYLES[st].color} strokeWidth={3} strokeDasharray={MATERIAL_STYLES[st].dash} />
                                        <text x={18} y={3} fontSize={8.5} fontWeight="700" fill="#334155" fontFamily="system-ui, sans-serif">
                                            {MATERIAL_STYLES[st].short}
                                        </text>
                                    </g>
                                ))}
                                <g transform="translate(352, -4)">
                                    <line x1={0} y1={0} x2={16} y2={0} stroke="#dc2626" strokeWidth={3} strokeDasharray="4 3" />
                                    <text x={20} y={3} fontSize={8.5} fontWeight="800" fill="#dc2626" fontFamily="system-ui, sans-serif">
                                        Demo Only
                                    </text>
                                </g>
                                <g transform="translate(448, -4)">
                                    <line x1={0} y1={-1.5} x2={18} y2={-1.5} stroke="#9333ea" strokeWidth={3} />
                                    <line x1={0} y1={2} x2={18} y2={2} stroke="#dc2626" strokeWidth={1.8} strokeDasharray="3 2" />
                                    <text x={22} y={3} fontSize={8.5} fontWeight="800" fill="#7e22ce" fontFamily="system-ui, sans-serif">
                                        Demo + Build
                                    </text>
                                </g>
                            </g>

                            {/* Placed Elements */}
                            {orderedElements.map(el => {
                                if (el.kind === 'fence') return renderFenceElement(el);
                                if (el.kind === 'box') return renderBoxElement(el);
                                if (el.kind === 'stamp') return renderStampElement(el);
                                if (el.kind === 'gate') return renderGateElement(el);
                                if (el.kind === 'text') return renderTextElement(el);
                                if (el.kind === 'freehand') return renderFreehandElement(el);
                                return null;
                            })}

                            {/* Top Anti-Collision Label Layer (Fence & Gate Pills — Zero Overlap + Draggable with Apple Pencil/Mouse!) */}
                            <g>
                                {elements.map((el) => {
                                    if (el.kind === 'fence') {
                                        const pos = resolvedLabels.get(el.id);
                                        if (!pos) return null;
                                        const mode = resolveWorkMode(el);
                                        const matKey: Exclude<FenceStyle, 'demo'> = el.style === 'demo' ? 'wood' : el.style;
                                        const matCfg = MATERIAL_STYLES[matKey];
                                        const primaryColor = mode === 'demo' ? '#dc2626' : mode === 'demo_and_build' ? '#9333ea' : matCfg.color;
                                        const isSelected = !presentationMode && el.id === selectedId;
                                        const lenStr = el.lengthFt ? `${el.lengthFt}'` : '';
                                        const hTag = el.heightFt || '6ft';
                                        const modeTag = mode === 'demo'
                                            ? 'DEMO'
                                            : mode === 'demo_and_build'
                                                ? `${hTag} DEMO+${matCfg.short.toUpperCase()}`
                                                : `${hTag} ${matCfg.short}`;
                                        const badgeText = [lenStr, el.label || (lenStr ? modeTag : '')].filter(Boolean).join(' ');
                                        const edge = getPillEdgePoint(pos.anchorX, pos.anchorY, pos.x, pos.y, pos.w, pos.h);
                                        const distFromAnchor = Math.hypot(edge.x - pos.anchorX, edge.y - pos.anchorY);
                                        return (
                                            <g key={`lbl-${el.id}`}>
                                                {distFromAnchor > 4 && (
                                                    <>
                                                        <line
                                                            x1={pos.anchorX}
                                                            y1={pos.anchorY}
                                                            x2={edge.x}
                                                            y2={edge.y}
                                                            stroke={primaryColor}
                                                            strokeWidth={1.15}
                                                            strokeOpacity={0.55}
                                                            strokeDasharray="3 2.5"
                                                            pointerEvents="none"
                                                        />
                                                        <circle cx={pos.anchorX} cy={pos.anchorY} r={2.3} fill={primaryColor} fillOpacity={0.7} pointerEvents="none" />
                                                    </>
                                                )}
                                                <g
                                                    transform={`translate(${pos.x}, ${pos.y})`}
                                                    onPointerDown={(e) => startLabelDrag(e, el, pos.x, pos.y)}
                                                    onDoubleClick={(e) => {
                                                        if (presentationMode) return;
                                                        e.stopPropagation();
                                                        resetLabelPosition(el.id);
                                                    }}
                                                    style={{ cursor: presentationMode ? 'default' : 'grab' }}
                                                >
                                                    <rect
                                                        x={-pos.w / 2} y={-pos.h / 2} width={pos.w} height={pos.h} rx={6}
                                                        fill={mode === 'demo_and_build' ? '#faf5ff' : mode === 'demo' ? '#fef2f2' : '#ffffff'}
                                                        fillOpacity={0.98}
                                                        stroke={primaryColor} strokeWidth={isSelected ? 2.2 : 1.4}
                                                    />
                                                    <text
                                                        x={0} y={3.5} textAnchor="middle"
                                                        fontSize={10} fontWeight="800"
                                                        fontFamily="system-ui, -apple-system, sans-serif" fill={primaryColor}
                                                    >
                                                        {badgeText}
                                                    </text>
                                                </g>
                                            </g>
                                        );
                                    }

                                    if (el.kind === 'gate') {
                                        const pos = resolvedLabels.get(el.id);
                                        if (!pos) return null;
                                        const isDouble = el.gateType === 'double';
                                        const isSelected = !presentationMode && el.id === selectedId;
                                        const edge = getPillEdgePoint(pos.anchorX, pos.anchorY, pos.x, pos.y, pos.w, pos.h);
                                        const distFromAnchor = Math.hypot(edge.x - pos.anchorX, edge.y - pos.anchorY);
                                        return (
                                            <g key={`lbl-${el.id}`}>
                                                {distFromAnchor > 6 && (
                                                    <>
                                                        <line
                                                            x1={pos.anchorX}
                                                            y1={pos.anchorY}
                                                            x2={edge.x}
                                                            y2={edge.y}
                                                            stroke="#059669"
                                                            strokeWidth={1.15}
                                                            strokeOpacity={0.55}
                                                            strokeDasharray="3 2.5"
                                                            pointerEvents="none"
                                                        />
                                                        <circle cx={pos.anchorX} cy={pos.anchorY} r={2.3} fill="#059669" fillOpacity={0.7} pointerEvents="none" />
                                                    </>
                                                )}
                                                <g
                                                    transform={`translate(${pos.x}, ${pos.y})`}
                                                    onPointerDown={(e) => startLabelDrag(e, el, pos.x, pos.y)}
                                                    onDoubleClick={(e) => {
                                                        if (presentationMode) return;
                                                        e.stopPropagation();
                                                        resetLabelPosition(el.id);
                                                    }}
                                                    style={{ cursor: presentationMode ? 'default' : 'grab' }}
                                                >
                                                    <rect
                                                        x={-pos.w / 2} y={-pos.h / 2} width={pos.w} height={pos.h} rx={5.5}
                                                        fill="#ecfdf5" fillOpacity={0.98}
                                                        stroke="#059669" strokeWidth={isSelected ? 2.2 : 1.4}
                                                    />
                                                    <text
                                                        x={0} y={3.5} textAnchor="middle"
                                                        fontSize={10} fontWeight="800"
                                                        fontFamily="system-ui, -apple-system, sans-serif" fill="#065f46"
                                                    >
                                                        {el.widthFt}' {isDouble ? 'DBL GATE' : 'GATE'}
                                                    </text>
                                                </g>
                                            </g>
                                        );
                                    }

                                    return null;
                                })}
                            </g>

                            {/* Active Draft Element */}
                            {draftElement && (
                                <>
                                    {draftElement.kind === 'fence' && renderFenceElement(draftElement, true)}
                                    {draftElement.kind === 'box' && renderBoxElement(draftElement, true)}
                                    {draftElement.kind === 'freehand' && renderFreehandElement(draftElement, true)}
                                </>
                            )}

                            {/* Active Chain Anchor Point */}
                            {chainDraw && lastChainPoint && activeTool === 'fence' && !presentationMode && (
                                <g data-selection-ui="true" pointerEvents="none">
                                    <circle cx={lastChainPoint.x} cy={lastChainPoint.y} r={13} fill="#06b6d4" fillOpacity={0.22} stroke="#0891b2" strokeWidth={2} strokeDasharray="3 2" />
                                    <circle cx={lastChainPoint.x} cy={lastChainPoint.y} r={4} fill="#0891b2" />
                                </g>
                            )}

                            {/* Apple Pencil Hover / Precision CAD Crosshair */}
                            {hoverPoint && !dragState && !presentationMode && (
                                <g data-selection-ui="true" pointerEvents="none">
                                    {hoverPoint.snappedNode ? (
                                        <>
                                            <circle cx={hoverPoint.x} cy={hoverPoint.y} r={13} fill="#10b981" fillOpacity={0.2} stroke="#059669" strokeWidth={2.2} />
                                            <circle cx={hoverPoint.x} cy={hoverPoint.y} r={3.5} fill="#059669" />
                                        </>
                                    ) : (
                                        <g stroke="#0ea5e9" strokeWidth={1.2} opacity={0.6}>
                                            <line x1={hoverPoint.x - 10} y1={hoverPoint.y} x2={hoverPoint.x + 10} y2={hoverPoint.y} />
                                            <line x1={hoverPoint.x} y1={hoverPoint.y - 10} x2={hoverPoint.x} y2={hoverPoint.y + 10} />
                                        </g>
                                    )}
                                </g>
                            )}

                            {/* Magnetic Corner Snap Ring while dragging */}
                            {snapIndicator && (
                                <g data-selection-ui="true" pointerEvents="none">
                                    <circle cx={snapIndicator.x} cy={snapIndicator.y} r={15} fill="#10b981" fillOpacity={0.24} stroke="#059669" strokeWidth={2.5} />
                                    <circle cx={snapIndicator.x} cy={snapIndicator.y} r={4} fill="#059669" />
                                </g>
                            )}
                        </svg>
                    </div>
                </div>

                {/* ── FLOATING BACKGROUND PHOTO OPACITY POPOVER ── */}
                {showBgControls && bgImage && !presentationMode && (
                    <div className="absolute bottom-16 right-3 z-30 bg-slate-900/95 backdrop-blur-xl text-white p-3 rounded-2xl shadow-2xl border border-slate-700 w-64 space-y-2.5 text-xs">
                        <div className="flex items-center justify-between">
                            <span className="font-black text-[11px] uppercase tracking-wider text-emerald-400">Satellite / Photo Layer</span>
                            <button type="button" onClick={() => setShowBgControls(false)} className="text-slate-400 hover:text-white">
                                <X className="w-4 h-4" />
                            </button>
                        </div>
                        <div className="space-y-1">
                            <div className="flex justify-between text-[10px] text-slate-300 font-bold">
                                <span>Opacity</span>
                                <span>{Math.round(bgImage.opacity * 100)}%</span>
                            </div>
                            <input
                                type="range" min="0.1" max="0.9" step="0.05"
                                value={bgImage.opacity}
                                onChange={(e) => setBgImage(prev => prev ? { ...prev, opacity: parseFloat(e.target.value) } : null)}
                                className="w-full accent-emerald-400"
                            />
                        </div>
                        <div className="space-y-1">
                            <div className="flex justify-between text-[10px] text-slate-300 font-bold">
                                <span>Scale</span>
                                <span>{Math.round(bgImage.scale * 100)}%</span>
                            </div>
                            <input
                                type="range" min="0.5" max="1.8" step="0.05"
                                value={bgImage.scale}
                                onChange={(e) => setBgImage(prev => prev ? { ...prev, scale: parseFloat(e.target.value) } : null)}
                                className="w-full accent-emerald-400"
                            />
                        </div>
                        <div className="flex gap-1.5 pt-1">
                            <button
                                type="button"
                                onClick={() => bgFileInputRef.current?.click()}
                                className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-200 py-1.5 rounded-xl font-bold text-[11px]"
                            >
                                Replace
                            </button>
                            <button
                                type="button"
                                onClick={() => { setBgImage(null); setShowBgControls(false); }}
                                className="flex-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 py-1.5 rounded-xl font-bold text-[11px]"
                            >
                                Remove
                            </button>
                        </div>
                    </div>
                )}

                {/* ── FLOATING BOTTOM-LEFT PRECISION & HISTORY DOCK (APPLE PENCIL + CAD CONTROLS) ── */}
                {!presentationMode && (
                    <div className="absolute bottom-3 left-3 z-30 flex items-center gap-1.5 bg-[#0a192f] text-white px-2.5 py-1.5 rounded-2xl shadow-2xl border border-slate-700">
                        <button
                            type="button"
                            onClick={() => setApplePencilOnly(p => !p)}
                            className={`px-2.5 h-9 rounded-xl text-[10px] font-black flex items-center gap-1 transition-all active:scale-95 ${
                                applePencilOnly ? 'bg-indigo-600 text-white shadow-md ring-1 ring-indigo-400' : 'bg-slate-800/80 hover:bg-slate-700 text-slate-100'
                            }`}
                            title="Apple Pencil Mode: Stylus draws, fingers pan & zoom (Palm Rejection)"
                        >
                            {applePencilOnly ? <Lock className="w-3.5 h-3.5" /> : <PenLine className="w-3.5 h-3.5 text-indigo-300" />}
                            <span>Pencil</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setOrthoSnap(o => !o)}
                            className={`px-2.5 h-9 rounded-xl text-[10px] font-black flex items-center gap-1 transition-all active:scale-95 ${
                                orthoSnap ? 'bg-emerald-600 text-white shadow-md' : 'bg-slate-800/80 hover:bg-slate-700 text-slate-200'
                            }`}
                            title="Auto-snap 90° / 45° Angles"
                        >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>90°/45°</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => setSnapToGrid(s => !s)}
                            className={`px-2.5 h-9 rounded-xl text-[10px] font-black flex items-center gap-1 transition-all active:scale-95 ${
                                snapToGrid ? 'bg-emerald-600 text-white shadow-md' : 'bg-slate-800/80 hover:bg-slate-700 text-slate-200'
                            }`}
                            title="Magnetic Corner & Grid Snap"
                        >
                            <Magnet className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Snap</span>
                        </button>
                        <button
                            type="button"
                            onClick={() => { setChainDraw(c => !c); setLastChainPoint(null); }}
                            className={`px-2.5 h-9 rounded-xl text-[10px] font-black flex items-center gap-1 transition-all active:scale-95 ${
                                chainDraw ? 'bg-cyan-500 text-slate-950 shadow-md' : 'bg-slate-800/80 hover:bg-slate-700 text-slate-100'
                            }`}
                            title="Continuous Perimeter Chain Mode"
                        >
                            <Link2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Chain</span>
                        </button>
                        <div className="relative">
                            <button
                                type="button"
                                onClick={() => setShowScaleMenu(s => !s)}
                                className={`px-2.5 h-9 rounded-xl text-[10px] font-black flex items-center gap-1 transition-all active:scale-95 ${
                                    showScaleMenu
                                        ? 'bg-teal-400 text-slate-950 shadow-md'
                                        : 'bg-teal-600 hover:bg-teal-500 text-white shadow-md'
                                }`}
                                title="Choose Drawing Scale (1:10' up to 1:100' for 100ft–1,280ft lots)"
                            >
                                <Ruler className="w-3.5 h-3.5" />
                                <span>Scale {activeScaleCfg.label}</span>
                            </button>

                            {showScaleMenu && (
                                <div className="absolute bottom-12 left-0 w-72 bg-[#0a192f] text-white rounded-2xl shadow-2xl border-2 border-teal-500/60 p-2.5 space-y-1.5 z-50">
                                    <div className="flex items-center justify-between px-1.5 pb-1.5 border-b border-slate-700">
                                        <span className="text-[10px] font-black uppercase tracking-wider text-teal-300">
                                            Architectural Drawing Scale
                                        </span>
                                        <button type="button" onClick={() => setShowScaleMenu(false)} className="text-slate-300 hover:text-white">
                                            <X className="w-3.5 h-3.5" />
                                        </button>
                                    </div>

                                    {SCALE_ORDER.map(sc => {
                                        const cfg = SCALE_PRESETS[sc];
                                        const active = scaleFtPerSquare === sc;
                                        return (
                                            <button
                                                key={sc}
                                                type="button"
                                                onClick={() => {
                                                    setScaleFtPerSquare(sc);
                                                    setShowScaleMenu(false);
                                                }}
                                                className={`w-full text-left px-2.5 py-2 rounded-xl flex items-center justify-between gap-2 transition-all ${
                                                    active
                                                        ? 'bg-teal-600 text-white shadow-md'
                                                        : 'bg-slate-800/80 hover:bg-slate-700 text-slate-100'
                                                }`}
                                            >
                                                <div>
                                                    <div className="flex items-center gap-1.5">
                                                        <span className={`font-black text-xs ${active ? 'text-white' : 'text-teal-300'}`}>{cfg.label}</span>
                                                        <span className="font-bold text-[11px]">{cfg.name}</span>
                                                    </div>
                                                    <p className={`text-[10px] ${active ? 'text-teal-100' : 'text-slate-300'}`}>{cfg.desc}</p>
                                                </div>
                                                {active && <Check className="w-4 h-4 text-white shrink-0" />}
                                            </button>
                                        );
                                    })}

                                    {elements.some(e => e.kind === 'fence') && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                const next = elements.map(el => {
                                                    if (el.kind !== 'fence') return el;
                                                    const dist = Math.hypot(el.x2 - el.x1, el.y2 - el.y1);
                                                    return { ...el, lengthFt: String(Math.max(1, Math.round(dist / pxPerFt))) };
                                                });
                                                pushHistory(next);
                                                setShowScaleMenu(false);
                                            }}
                                            className="w-full mt-1 py-2 px-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wide flex items-center justify-center gap-1 shadow"
                                        >
                                            <RefreshCw className="w-3 h-3" /> Recalculate Drawn Lines to {activeScaleCfg.label}
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="w-px h-5 bg-slate-600 mx-0.5" />

                        <button
                            type="button"
                            onClick={handleUndo}
                            disabled={historyIndex === 0}
                            className="w-9 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-white disabled:opacity-35 flex items-center justify-center active:scale-90"
                            title="Undo"
                        >
                            <Undo2 className="w-4 h-4" />
                        </button>
                        <button
                            type="button"
                            onClick={handleRedo}
                            disabled={historyIndex >= historyLength - 1}
                            className="w-9 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-white disabled:opacity-35 flex items-center justify-center active:scale-90"
                            title="Redo"
                        >
                            <Redo2 className="w-4 h-4" />
                        </button>
                        <button
                            type="button"
                            onClick={handleClearAll}
                            className="w-9 h-9 rounded-xl bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center active:scale-90 shadow"
                            title="Clear Canvas"
                        >
                            <Eraser className="w-4 h-4" />
                        </button>
                    </div>
                )}

                {/* ── FLOATING BOTTOM-RIGHT ZOOM, GRID & SATELLITE PHOTO DOCK ── */}
                <div className="absolute bottom-3 right-3 z-30 flex items-center gap-1.5 bg-[#0a192f] text-white px-2.5 py-1.5 rounded-2xl shadow-2xl border border-slate-700">
                    {!presentationMode && (
                        <>
                            <button
                                type="button"
                                onClick={() => bgImage ? setShowBgControls(s => !s) : bgFileInputRef.current?.click()}
                                className={`px-2.5 h-9 rounded-xl text-[10px] font-black flex items-center gap-1 transition-all active:scale-95 ${
                                    bgImage ? 'bg-emerald-600 text-white shadow-md' : 'bg-slate-800/80 hover:bg-slate-700 text-slate-100'
                                }`}
                                title="Upload Google Maps / Aerial Property Photo Underlay"
                            >
                                <ImagePlus className="w-3.5 h-3.5 text-emerald-400" />
                                <span className="hidden sm:inline">{bgImage ? 'Map Layer' : 'Map Photo'}</span>
                            </button>
                            <div className="w-px h-5 bg-slate-600 mx-0.5" />
                        </>
                    )}
                    <button
                        type="button"
                        onClick={() => handleZoomBy(-0.2)}
                        className="w-8 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-white flex items-center justify-center active:scale-90"
                        title="Zoom Out"
                    >
                        <ZoomOut className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        onClick={handleResetView}
                        className="px-2 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-white text-[11px] font-black tabular-nums"
                        title="Reset View"
                    >
                        {Math.round(zoom * 100)}%
                    </button>
                    <button
                        type="button"
                        onClick={() => handleZoomBy(0.2)}
                        className="w-8 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-white flex items-center justify-center active:scale-90"
                        title="Zoom In"
                    >
                        <ZoomIn className="w-4 h-4" />
                    </button>
                    <button
                        type="button"
                        onClick={handleResetView}
                        className="w-8 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-emerald-400 flex items-center justify-center active:scale-90"
                        title="Fit Canvas"
                    >
                        <Maximize2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowGrid(g => !g)}
                        className={`w-8 h-9 rounded-xl flex items-center justify-center active:scale-90 ${showGrid ? 'bg-emerald-600 text-white shadow-md' : 'bg-slate-800/80 hover:bg-slate-700 text-slate-200'}`}
                        title="Toggle Blueprint Grid"
                    >
                        <Grid className="w-3.5 h-3.5" />
                    </button>
                </div>
            </div>

            {/* ── COMPACT MODERN NOTES FOOTER ── */}
            {!presentationMode && (
                <div className="bg-[#071122] border-t border-slate-800 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0 z-30">
                    <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                        <Compass className="w-4 h-4 text-emerald-400 shrink-0" />
                        <input
                            type="text"
                            value={sketchNotes}
                            onChange={(e) => setSketchNotes(e.target.value)}
                            placeholder="Field sketch notes (slope, 6ft privacy wood, demo haul-away, neighbor tie-in)..."
                            className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-100 placeholder:text-slate-500 outline-none focus:border-emerald-400"
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold active:scale-95"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveSketch}
                            disabled={isSaving}
                            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md active:scale-95"
                        >
                            <Save className="w-4 h-4" /> {isSaving ? 'Saving...' : 'Save Sketch to Lead'}
                        </button>
                    </div>
                </div>
            )}

            {/* ── LIVE MATERIAL TAKEOFF & TOTAL ESTIMATE PREVIEW MODAL ── */}
            {showTakeoffModal && (
                <div
                    className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-[10000] flex items-center justify-center p-3 md:p-6 select-text"
                    onClick={() => setShowTakeoffModal(false)}
                >
                    <div
                        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="bg-[#0a192f] text-white px-5 py-4 flex items-center justify-between border-b-2 border-emerald-500">
                            <div>
                                <div className="flex items-center gap-2">
                                    <Package className="w-5 h-5 text-emerald-400" />
                                    <h4 className="font-black text-sm uppercase tracking-wider">Material Takeoff & Price Estimate</h4>
                                </div>
                                <p className="text-[11px] text-slate-300 mt-0.5">
                                    {clientName || 'Fencing Lead'} • Height: <span className="text-emerald-300 font-bold">{takeoff.heightsSummary}</span>
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowTakeoffModal(false)}
                                className="p-2 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-5 overflow-y-auto space-y-5">
                            {/* Top KPI Row */}
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                <div className="bg-[#0a192f] text-white p-3.5 rounded-2xl">
                                    <p className="text-[10px] font-black uppercase text-emerald-400">Total To Pay</p>
                                    <p className="text-xl font-black mt-0.5 tabular-nums">
                                        ${takeoff.grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </p>
                                </div>
                                <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-2xl">
                                    <p className="text-[10px] font-black uppercase text-slate-500">Panels / Pickets</p>
                                    <p className="text-lg font-black text-slate-900 mt-0.5">{takeoff.totalPanels} Panels</p>
                                    {takeoff.totalWoodPickets > 0 && (
                                        <p className="text-[11px] font-bold text-amber-700">{takeoff.totalWoodPickets} Wood Pickets</p>
                                    )}
                                </div>
                                <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-2xl">
                                    <p className="text-[10px] font-black uppercase text-slate-500">Total Posts</p>
                                    <p className="text-lg font-black text-slate-900 mt-0.5">{takeoff.totalPosts} Posts</p>
                                    <p className="text-[10px] font-bold text-slate-600">
                                        C:{takeoff.cornerPosts} • E:{takeoff.endPosts} • L:{takeoff.linePosts} • G:{takeoff.gatePosts}
                                    </p>
                                </div>
                                <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-2xl">
                                    <p className="text-[10px] font-black uppercase text-slate-500">Concrete Bags</p>
                                    <p className="text-lg font-black text-emerald-700 mt-0.5">{takeoff.concreteBags} Bags</p>
                                    <p className="text-[10px] font-bold text-slate-500">50–60 lb Fast-Set</p>
                                </div>
                            </div>

                            {/* Price Estimate Breakdown */}
                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <h5 className="text-xs font-black uppercase tracking-wider text-slate-700">Price Breakdown (Synced with AI Estimator)</h5>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowTakeoffModal(false);
                                            setDraftRates({ ...fenceRates });
                                            setShowPricingModal(true);
                                        }}
                                        className="text-[11px] font-black text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-lg flex items-center gap-1"
                                    >
                                        <DollarSign className="w-3 h-3" /> Edit Prices
                                    </button>
                                </div>
                                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                                    <table className="w-full text-xs">
                                        <thead className="bg-slate-100 text-slate-600 font-black text-[10px] uppercase">
                                            <tr>
                                                <th className="text-left px-3 py-2">Scope Item</th>
                                                <th className="text-center px-2 py-2">Qty</th>
                                                <th className="text-right px-2 py-2">Rate</th>
                                                <th className="text-right px-3 py-2">Subtotal</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {takeoff.costLines.length === 0 ? (
                                                <tr>
                                                    <td colSpan={4} className="px-3 py-4 text-center text-slate-400">
                                                        Draw fence lines or gates to calculate estimate.
                                                    </td>
                                                </tr>
                                            ) : (
                                                takeoff.costLines.map(line => (
                                                    <tr key={line.id} className="hover:bg-slate-50">
                                                        <td className="px-3 py-2 font-bold text-slate-800">{line.description}</td>
                                                        <td className="px-2 py-2 text-center font-semibold text-slate-600">{line.qty} {line.unit}</td>
                                                        <td className="px-2 py-2 text-right text-slate-600">${line.unitPrice.toFixed(2)}</td>
                                                        <td className="px-3 py-2 text-right font-black text-slate-900">
                                                            ${line.subtotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                        <tfoot className="bg-emerald-50 border-t border-emerald-200">
                                            <tr>
                                                <td colSpan={3} className="px-3 py-2.5 font-black text-emerald-900 uppercase">Total Estimated Investment</td>
                                                <td className="px-3 py-2.5 text-right font-black text-sm text-emerald-800">
                                                    ${takeoff.grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                </td>
                                            </tr>
                                        </tfoot>
                                    </table>
                                </div>
                            </div>

                            {/* Broken-Down Material List */}
                            <div>
                                <h5 className="text-xs font-black uppercase tracking-wider text-slate-700 mb-2">Broken-Down Material List (Crew Takeoff)</h5>
                                <div className="border border-slate-200 rounded-2xl overflow-hidden">
                                    <table className="w-full text-xs">
                                        <thead className="bg-teal-700 text-white font-black text-[10px] uppercase">
                                            <tr>
                                                <th className="text-left px-3 py-2">Material</th>
                                                <th className="text-left px-2 py-2">Specification</th>
                                                <th className="text-center px-2 py-2">Qty</th>
                                                <th className="text-left px-3 py-2">Notes</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                            {takeoff.materialList.length === 0 ? (
                                                <tr>
                                                    <td colSpan={4} className="px-3 py-4 text-center text-slate-400">
                                                        No new-build fence lines drawn yet.
                                                    </td>
                                                </tr>
                                            ) : (
                                                takeoff.materialList.map((m, i) => (
                                                    <tr key={i} className="hover:bg-slate-50">
                                                        <td className="px-3 py-2 font-black text-slate-800">{m.item}</td>
                                                        <td className="px-2 py-2 text-slate-600">{m.specification}</td>
                                                        <td className="px-2 py-2 text-center font-black text-teal-700 whitespace-nowrap">
                                                            {m.qty} {m.unit}
                                                        </td>
                                                        <td className="px-3 py-2 text-slate-500 text-[11px]">{m.notes}</td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>

                        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                            <button
                                type="button"
                                onClick={() => setShowTakeoffModal(false)}
                                className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold"
                            >
                                Close
                            </button>
                            <div className="flex flex-wrap items-center gap-2">
                                {onCreateProposal && (
                                    <button
                                        type="button"
                                        onClick={handleCreateProposalFromSketch}
                                        disabled={isSaving || !elements.some(e => e.kind === 'fence' || e.kind === 'gate')}
                                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow"
                                    >
                                        <Sparkles className="w-4 h-4" /> Convert to Formal Proposal
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowTakeoffModal(false);
                                        handleDownloadPdf();
                                    }}
                                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow"
                                >
                                    <FileText className="w-4 h-4" /> Download 2-Page PDF Report
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ── EDIT FENCE PRICES MODAL (100% SYNCED WITH AI ESTIMATOR & SUPABASE) ── */}
            {showPricingModal && (
                <div
                    className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-[10000] flex items-center justify-center p-3 md:p-6 select-text"
                    onClick={() => setShowPricingModal(false)}
                >
                    <div
                        className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="bg-[#0a192f] text-white px-5 py-4 flex items-center justify-between border-b-2 border-amber-400">
                            <div>
                                <div className="flex items-center gap-2">
                                    <DollarSign className="w-5 h-5 text-amber-400" />
                                    <h4 className="font-black text-sm uppercase tracking-wider">Edit Fence Prices (AI Estimator Sync)</h4>
                                </div>
                                <p className="text-[11px] text-slate-300 mt-0.5">
                                    Changes here update both Fencing CAD Studio and AI Estimator across all devices.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowPricingModal(false)}
                                className="p-2 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <div className="p-5 overflow-y-auto space-y-4">
                            {ratesSaveMsg && (
                                <div className="bg-emerald-50 border border-emerald-300 text-emerald-800 px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2">
                                    <Check className="w-4 h-4 text-emerald-600" /> {ratesSaveMsg}
                                </div>
                            )}

                            {/* Demo & Gates */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                {[
                                    { key: 'demo' as keyof FenceRates, label: 'Demo ($/LF)', accent: 'border-rose-200 bg-rose-50/40' },
                                    { key: 'gate_single' as keyof FenceRates, label: 'Single Gate ($ ea)', accent: 'border-emerald-200 bg-emerald-50/40' },
                                    { key: 'gate_double' as keyof FenceRates, label: 'Double Gate ($ ea)', accent: 'border-emerald-200 bg-emerald-50/40' }
                                ].map(item => (
                                    <div key={item.key} className={`p-3 rounded-2xl border ${item.accent}`}>
                                        <label className="block text-[10px] font-black uppercase text-slate-600 mb-1">{item.label}</label>
                                        <div className="flex items-center bg-white border border-slate-300 rounded-xl px-2.5 py-1.5">
                                            <span className="text-slate-400 font-black text-xs mr-1">$</span>
                                            <input
                                                type="number"
                                                step="0.5"
                                                min="0"
                                                value={draftRates[item.key]}
                                                onChange={e => setDraftRates(prev => ({ ...prev, [item.key]: parseFloat(e.target.value) || 0 }))}
                                                className="w-full text-sm font-black text-slate-900 outline-none"
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Material x Height Grid */}
                            <div className="border border-slate-200 rounded-2xl overflow-hidden">
                                <table className="w-full text-xs">
                                    <thead className="bg-slate-100 text-slate-600 font-black text-[10px] uppercase">
                                        <tr>
                                            <th className="text-left px-3 py-2.5">Fence Material</th>
                                            <th className="text-center px-2 py-2.5">4ft ($/LF)</th>
                                            <th className="text-center px-2 py-2.5">6ft ($/LF)</th>
                                            <th className="text-center px-2 py-2.5">8ft ($/LF)</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {[
                                            { name: 'Chain Link', k4: 'chainlink_4ft', k6: 'chainlink_6ft', k8: 'chainlink_8ft', dot: '#475569' },
                                            { name: 'Wood Fence', k4: 'wood_4ft', k6: 'wood_6ft', k8: 'wood_8ft', dot: '#b45309' },
                                            { name: 'Vinyl Fence', k4: 'vinyl_4ft', k6: 'vinyl_6ft', k8: 'vinyl_8ft', dot: '#0284c7' },
                                            { name: 'Aluminum Fence', k4: 'aluminum_4ft', k6: 'aluminum_6ft', k8: 'aluminum_8ft', dot: '#0f172a' },
                                            { name: 'Custom Fence', k4: 'custom_4ft', k6: 'custom_6ft', k8: 'custom_8ft', dot: '#0d9488' }
                                        ].map(row => (
                                            <tr key={row.name}>
                                                <td className="px-3 py-2.5 font-black text-slate-800">
                                                    <div className="flex items-center gap-2">
                                                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: row.dot }} />
                                                        {row.name}
                                                    </div>
                                                </td>
                                                {([row.k4, row.k6, row.k8] as (keyof FenceRates)[]).map(k => (
                                                    <td key={k} className="px-2 py-2">
                                                        <div className="flex items-center bg-slate-50 border border-slate-300 rounded-xl px-2 py-1 focus-within:border-emerald-500 focus-within:bg-white">
                                                            <span className="text-slate-400 font-bold mr-1">$</span>
                                                            <input
                                                                type="number"
                                                                step="0.5"
                                                                min="0"
                                                                value={draftRates[k]}
                                                                onChange={e => setDraftRates(prev => ({ ...prev, [k]: parseFloat(e.target.value) || 0 }))}
                                                                className="w-full bg-transparent text-xs font-black text-slate-900 outline-none text-right"
                                                            />
                                                        </div>
                                                    </td>
                                                ))}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                            <button
                                type="button"
                                onClick={() => setDraftRates({ ...DEFAULT_FENCE_RATES })}
                                className="px-3 py-2 rounded-xl bg-slate-200/80 hover:bg-slate-200 text-slate-700 text-xs font-bold"
                            >
                                Reset Defaults
                            </button>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowPricingModal(false)}
                                    className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSavePricing}
                                    disabled={isSavingRates}
                                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow"
                                >
                                    <Save className="w-4 h-4" /> {isSavingRates ? 'Saving...' : 'Save & Sync Prices'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>,
        document.body
    );
};

export default FenceSketchModal;
