import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
    X, MousePointer2, Minus, Square, DoorOpen, Columns2, Type, Pencil,
    Trash2, Undo2, Redo2, Grid, Download, FileText, Save, RotateCw,
    FlipHorizontal, Eraser, Compass, ShieldCheck, Check, Plus,
    ZoomIn, ZoomOut, Maximize2, Magnet, Scissors, Hammer, RefreshCw,
    PenLine, SlidersHorizontal, Hand, Link2
} from 'lucide-react';
import { jsPDF } from 'jspdf';

export type FenceStyle = 'wood' | 'vinyl' | 'chainlink' | 'aluminum' | 'demo';
export type FenceWorkMode = 'new' | 'demo' | 'demo_and_build';

export interface FenceLineElement {
    id: string;
    kind: 'fence';
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    style: FenceStyle;
    workMode?: FenceWorkMode; // 'new' | 'demo' | 'demo_and_build'
    lengthFt: string;
    label?: string;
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

export type SketchElement =
    | FenceLineElement
    | BoxElement
    | GateElement
    | TextElement
    | FreehandElement;

export interface FenceSketchData {
    elements: SketchElement[];
    notes?: string;
    updatedAt: string;
    summary: {
        totalLF: number;          // Total New Construction LF (New + Demo&Build)
        newBuildLF?: number;      // Pure New Construction LF
        demoOnlyLF?: number;      // Pure Demo LF
        demoAndBuildLF?: number;  // Demo + New Construction LF (same line)
        totalDemoLF?: number;     // Total Demo LF (Demo Only + Demo&Build)
        singleGates: number;
        doubleGates: number;
        fenceSegments: number;
    };
}

interface FenceSketchModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSave: (sketchData: FenceSketchData, previewDataUrl: string) => void;
    initialData?: FenceSketchData | null;
    clientName?: string;
    projectAddress?: string;
}

type ToolType = 'select' | 'pan' | 'fence' | 'box' | 'gate_single' | 'gate_double' | 'text' | 'freehand';

const CANVAS_W = 1200;
const CANVAS_H = 760;
const GRID_SIZE = 20;
const NODE_SNAP_RADIUS = 16;

// Effective work mode resolver (keeps 100% compatibility with older sketches)
export const resolveWorkMode = (el: FenceLineElement): FenceWorkMode => {
    if (el.workMode) return el.workMode;
    return el.style === 'demo' ? 'demo' : 'new';
};

const MATERIAL_STYLES: Record<Exclude<FenceStyle, 'demo'>, { name: string; short: string; color: string; strokeWidth: number; dash?: string }> = {
    wood: { name: 'Wood', short: 'Wood', color: '#b45309', strokeWidth: 5 },
    vinyl: { name: 'Vinyl', short: 'Vinyl', color: '#0284c7', strokeWidth: 5 },
    chainlink: { name: 'Chain Link', short: 'Chain', color: '#475569', strokeWidth: 4, dash: '8 4' },
    aluminum: { name: 'Aluminum', short: 'Alum', color: '#0f172a', strokeWidth: 4.5 }
};

const WORK_MODE_META: Record<FenceWorkMode, { label: string; short: string; color: string; bg: string; border: string; badgeText: string }> = {
    new: {
        label: 'New Build',
        short: 'New',
        color: '#059669',
        bg: '#ecfdf5',
        border: '#10b981',
        badgeText: 'NEW'
    },
    demo: {
        label: 'Demo Only',
        short: 'Demo',
        color: '#dc2626',
        bg: '#fef2f2',
        border: '#ef4444',
        badgeText: 'DEMO'
    },
    demo_and_build: {
        label: 'Demo + Build',
        short: 'Demo+Build',
        color: '#9333ea',
        bg: '#faf5ff',
        border: '#a855f7',
        badgeText: 'DEMO+NEW'
    }
};

const BOX_PRESETS: Record<BoxPreset, { label: string; fill: string; stroke: string; defW: number; defH: number }> = {
    house: { label: 'HOUSE', fill: '#e2e8f0', stroke: '#1e293b', defW: 220, defH: 140 },
    garage: { label: 'GARAGE', fill: '#f1f5f9', stroke: '#334155', defW: 130, defH: 95 },
    shed: { label: 'SHED', fill: '#fef3c7', stroke: '#92400e', defW: 85, defH: 65 },
    deck: { label: 'DECK / PATIO', fill: '#ffedd5', stroke: '#c2410c', defW: 140, defH: 75 },
    pool: { label: 'POOL', fill: '#cffafe', stroke: '#0891b2', defW: 150, defH: 85 },
    driveway: { label: 'DRIVEWAY', fill: '#e5e7eb', stroke: '#64748b', defW: 115, defH: 150 },
    custom: { label: 'AREA', fill: '#f8fafc', stroke: '#0f766e', defW: 120, defH: 90 }
};

const TEXT_COLORS = [
    { name: 'Dark', value: '#0f172a' },
    { name: 'Emerald', value: '#059669' },
    { name: 'Purple (Demo+Build)', value: '#9333ea' },
    { name: 'Red (Demo)', value: '#dc2626' },
    { name: 'Blue', value: '#0284c7' },
    { name: 'Amber', value: '#b45309' }
];

const uid = () => Math.random().toString(36).substring(2, 10);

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
    initialData,
    clientName,
    projectAddress
}) => {
    const svgRef = useRef<SVGSVGElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const lengthInputRef = useRef<HTMLInputElement | null>(null);
    const textInputRef = useRef<HTMLInputElement | null>(null);

    const [elements, setElements] = useState<SketchElement[]>(initialData?.elements || []);
    const [history, setHistory] = useState<SketchElement[][]>([initialData?.elements || []]);
    const [historyIndex, setHistoryIndex] = useState(0);
    const [sketchNotes, setSketchNotes] = useState(initialData?.notes || '');

    // Drawing Tools & CAD Precision Modes
    const [activeTool, setActiveTool] = useState<ToolType>('fence');
    const [activeWorkMode, setActiveWorkMode] = useState<FenceWorkMode>('new');
    const [activeMaterial, setActiveMaterial] = useState<Exclude<FenceStyle, 'demo'>>('wood');
    const [activeBoxPreset, setActiveBoxPreset] = useState<BoxPreset>('house');
    const [activeTextColor, setActiveTextColor] = useState<string>('#0f172a');

    // Precision & iPad Pro Controls
    const [snapToGrid, setSnapToGrid] = useState(true);
    const [orthoSnap, setOrthoSnap] = useState(true);        // 0° / 45° / 90° angle lock (crucial on iPad!)
    const [chainDraw, setChainDraw] = useState(false);       // Continuous polyline snapping
    const [applePencilOnly, setApplePencilOnly] = useState(false); // Palm rejection: pen draws, finger pans
    const [showGrid, setShowGrid] = useState(true);
    const [snapIndicator, setSnapIndicator] = useState<{ x: number; y: number; type: 'node' | 'grid' } | null>(null);
    const [lastChainPoint, setLastChainPoint] = useState<{ x: number; y: number } | null>(null);

    // Viewport Zoom & Pan (Supports 2-Finger Pinch-Zoom on iPad Pro + Wheel Zoom on Desktop)
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const activePointersRef = useRef<Map<number, { x: number; y: number; type: string }>>(new Map());
    const pinchStartRef = useRef<{ dist: number; zoom: number; midX: number; midY: number; panX: number; panY: number } | null>(null);

    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [draftElement, setDraftElement] = useState<SketchElement | null>(null);

    const [dragState, setDragState] = useState<{
        mode: 'move' | 'endpoint1' | 'endpoint2' | 'resize' | 'draw_fence' | 'draw_box' | 'draw_freehand' | 'pan';
        pointerId: number;
        elementId?: string;
        startX: number;
        startY: number;
        startClientX?: number;
        startClientY?: number;
        origPan?: { x: number; y: number };
        origElement?: SketchElement;
    } | null>(null);

    // Lock body scroll on iPad Safari while modal is open
    useEffect(() => {
        if (!isOpen) return;
        const prevOverflow = document.body.style.overflow;
        const prevTouch = document.body.style.touchAction;
        document.body.style.overflow = 'hidden';
        document.body.style.touchAction = 'none';
        return () => {
            document.body.style.overflow = prevOverflow;
            document.body.style.touchAction = prevTouch;
        };
    }, [isOpen]);

    // Sync initialData on open
    useEffect(() => {
        if (isOpen) {
            const initEls = initialData?.elements ? JSON.parse(JSON.stringify(initialData.elements)) : [];
            setElements(initEls);
            setHistory([initEls]);
            setHistoryIndex(0);
            setSketchNotes(initialData?.notes || '');
            setSelectedId(null);
            setDraftElement(null);
            setDragState(null);
            setZoom(1);
            setPan({ x: 0, y: 0 });
            setLastChainPoint(null);
        }
    }, [isOpen, initialData]);

    const pushHistory = useCallback((nextElements: SketchElement[]) => {
        setHistory(prev => {
            const sliced = prev.slice(0, historyIndex + 1);
            return [...sliced, nextElements];
        });
        setHistoryIndex(prev => prev + 1);
        setElements(nextElements);
    }, [historyIndex]);

    const handleUndo = useCallback(() => {
        if (historyIndex > 0) {
            const nextIdx = historyIndex - 1;
            setHistoryIndex(nextIdx);
            setElements(history[nextIdx]);
            setSelectedId(null);
            setLastChainPoint(null);
        }
    }, [historyIndex, history]);

    const handleRedo = useCallback(() => {
        if (historyIndex < history.length - 1) {
            const nextIdx = historyIndex + 1;
            setHistoryIndex(nextIdx);
            setElements(history[nextIdx]);
            setSelectedId(null);
        }
    }, [historyIndex, history]);

    const selectedElement = useMemo(
        () => elements.find(e => e.id === selectedId) || null,
        [elements, selectedId]
    );

    const summary = useMemo(() => computeSketchSummary(elements), [elements]);

    // All snap nodes (fence endpoints + box corners) for magnetic CAD snapping
    const snapNodes = useMemo(() => {
        const nodes: { x: number; y: number }[] = [];
        elements.forEach(el => {
            if (el.kind === 'fence') {
                nodes.push({ x: el.x1, y: el.y1 }, { x: el.x2, y: el.y2 });
            } else if (el.kind === 'box') {
                nodes.push(
                    { x: el.x, y: el.y },
                    { x: el.x + el.width, y: el.y },
                    { x: el.x, y: el.y + el.height },
                    { x: el.x + el.width, y: el.y + el.height }
                );
            }
        });
        return nodes;
    }, [elements]);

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
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, selectedId, elements, pushHistory, handleUndo, handleRedo]);

    if (!isOpen) return null;

    // Exact CAD coordinate conversion using SVG ScreenCTM (works accurately at ANY zoom/pan/aspect on iPad Pro)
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

    // Magnetic snapping: checks existing vertices first, then grid
    const snapPoint = (raw: { x: number; y: number }, allowSnap = true, excludeId?: string): { x: number; y: number; snappedNode: boolean } => {
        if (!allowSnap) return { ...raw, snappedNode: false };

        // 1. Magnetic vertex snap (scaled inversely by zoom so precision stays crisp when zoomed in)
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

        // 2. Grid snap (fine 10px step = 2.5ft)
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

    // Apply 45°/90° orthogonal CAD angle constraint relative to anchor point
    const applyOrthoConstraint = (anchorX: number, anchorY: number, targetX: number, targetY: number, forceOrtho: boolean) => {
        if (!forceOrtho) return { x: targetX, y: targetY };
        const dx = targetX - anchorX;
        const dy = targetY - anchorY;
        const dist = Math.hypot(dx, dy);
        if (dist < 6) return { x: targetX, y: targetY };
        const angle = Math.atan2(dy, dx);
        // Snap to nearest 45° increment (0°, 45°, 90°, 135°, 180°, etc.) if within 12° threshold, or strictly if orthoSnap is ON
        const snapStep = Math.PI / 4; // 45 deg
        const nearest = Math.round(angle / snapStep) * snapStep;
        if (Math.abs(angle - nearest) < (16 * Math.PI) / 180) {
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

    // Split a selected fence line right at its midpoint (super useful for converting part of a demo line to Demo+Build or changing angle!)
    const handleSplitFenceLine = (fence: FenceLineElement) => {
        const midX = Math.round((fence.x1 + fence.x2) / 2);
        const midY = Math.round((fence.y1 + fence.y2) / 2);
        const origLen = parseFloat(fence.lengthFt);
        const halfLen = !isNaN(origLen) && origLen > 0 ? String(Math.round((origLen / 2) * 10) / 10) : '';

        const seg1: FenceLineElement = {
            ...fence,
            x2: midX,
            y2: midY,
            lengthFt: halfLen
        };
        const seg2: FenceLineElement = {
            ...fence,
            id: uid(),
            x1: midX,
            y1: midY,
            lengthFt: halfLen
        };

        const idx = elements.findIndex(e => e.id === fence.id);
        const next = [...elements];
        next.splice(idx, 1, seg1, seg2);
        pushHistory(next);
        setSelectedId(seg2.id);
    };

    const handleResetView = () => {
        setZoom(1);
        setPan({ x: 0, y: 0 });
    };

    const handleZoomBy = (delta: number) => {
        setZoom(prev => Math.max(0.6, Math.min(3.5, Math.round((prev + delta) * 100) / 100)));
    };

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
        if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0) {
            e.preventDefault();
            const factor = e.deltaY < 0 ? 0.14 : -0.14;
            setZoom(prev => Math.max(0.6, Math.min(3.5, Math.round((prev + factor) * 100) / 100)));
        }
    };

    const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
        // Track multi-touch pointers for iPad Pro 2-finger pinch zoom & pan!
        activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

        // If 2 fingers touch screen -> enter smooth pinch-zoom / 2-finger pan mode & cancel any draft stroke
        if (activePointersRef.current.size === 2) {
            const pts = Array.from(activePointersRef.current.values()) as { x: number; y: number; type: string }[];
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

        if (e.button !== 0 && e.pointerType === 'mouse') return;

        // Apple Pencil Only mode: finger touches smoothly pan the canvas instead of drawing!
        const isFingerPan = (applePencilOnly && e.pointerType === 'touch') || activeTool === 'pan';
        if (isFingerPan) {
            setDragState({
                mode: 'pan',
                pointerId: e.pointerId,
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

        if (activeTool === 'fence') {
            // If Chain Draw is ON and we have a last point, start from last point if user taps away, or snap normally
            const startPt = (chainDraw && lastChainPoint && Math.hypot(snapped.x - lastChainPoint.x, snapped.y - lastChainPoint.y) > 25)
                ? lastChainPoint
                : { x: snapped.x, y: snapped.y };
            const endPt = (chainDraw && lastChainPoint && Math.hypot(snapped.x - lastChainPoint.x, snapped.y - lastChainPoint.y) > 25)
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
                lengthFt: distPx > 12 ? String(Math.max(1, Math.round(distPx / 4))) : '',
                label: ''
            };
            setDraftElement(newFence);
            setDragState({ mode: 'draw_fence', pointerId: e.pointerId, startX: startPt.x, startY: startPt.y });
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
            setDragState({ mode: 'draw_box', pointerId: e.pointerId, startX: snapped.x, startY: snapped.y });
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
            return;
        }

        if (activeTool === 'gate_single' || activeTool === 'gate_double') {
            const isDouble = activeTool === 'gate_double';
            // Auto-align gate angle to the nearest fence line if dropped on/near one!
            let autoRot = 0;
            let bestDist = 28;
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
            setSelectedId(newGate.id);
            setActiveTool('select');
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
                strokeWidth: 2.8
            };
            setDraftElement(newPath);
            setDragState({ mode: 'draw_freehand', pointerId: e.pointerId, startX: raw.x, startY: raw.y });
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
        }
    };

    const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
        if (activePointersRef.current.has(e.pointerId)) {
            activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
        }

        // Handle 2-finger pinch-zoom & pan on iPad Pro
        if (activePointersRef.current.size === 2 && pinchStartRef.current) {
            const pts = Array.from(activePointersRef.current.values()) as { x: number; y: number; type: string }[];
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

            // If magnetically snapped to a node, honor exact node; otherwise apply Ortho 45°/90° snap
            if (!snapped.snappedNode) {
                const constrained = applyOrthoConstraint(draftElement.x1, draftElement.y1, finalX, finalY, orthoSnap || e.shiftKey);
                finalX = constrained.x;
                finalY = constrained.y;
                setSnapIndicator(null);
            } else {
                setSnapIndicator({ x: finalX, y: finalY, type: 'node' });
            }

            const distPx = Math.hypot(finalX - draftElement.x1, finalY - draftElement.y1);
            const estFt = Math.max(1, Math.round(distPx / 4));
            setDraftElement({
                ...draftElement,
                x2: finalX,
                y2: finalY,
                lengthFt: distPx > 12 ? String(estFt) : ''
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
            if (!last || Math.hypot(raw.x - last.x, raw.y - last.y) > 2.5) {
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
                if (orig.kind === 'box' || orig.kind === 'gate' || orig.kind === 'text') {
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
                setSnapIndicator({ x: nx, y: ny, type: 'node' });
            } else {
                setSnapIndicator(null);
                const constrained = applyOrthoConstraint(anchorX, anchorY, nx, ny, orthoSnap || e.shiftKey);
                nx = constrained.x;
                ny = constrained.y;
            }

            updateElement(dragState.elementId, (el) => {
                if (el.kind !== 'fence') return el;
                return dragState.mode === 'endpoint1'
                    ? { ...el, x1: nx, y1: ny }
                    : { ...el, x2: nx, y2: ny };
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
        activePointersRef.current.delete(e.pointerId);
        if (activePointersRef.current.size < 2) {
            pinchStartRef.current = null;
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
            if (dist >= 14) {
                pushHistory([...elements, draftElement]);
                setSelectedId(draftElement.id);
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
            setSelectedId(finalBox.id);
            setDraftElement(null);
            setDragState(null);
            return;
        }

        if (dragState.mode === 'draw_freehand' && draftElement && draftElement.kind === 'freehand') {
            if (draftElement.points.length > 2) {
                pushHistory([...elements, draftElement]);
                setSelectedId(draftElement.id);
            }
            setDraftElement(null);
            setDragState(null);
            return;
        }

        if (dragState.mode === 'move' || dragState.mode === 'endpoint1' || dragState.mode === 'endpoint2' || dragState.mode === 'resize') {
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
        // Allow grabbing endpoint handles or tapping a fence badge to modify right in place even while in Fence/Demo tool!
        if (activeTool !== 'select' && !allowWhenDrawing) return;
        if (applePencilOnly && e.pointerType === 'touch') return;
        e.stopPropagation();
        setSelectedId(el.id);
        const raw = clientToSvg(e.clientX, e.clientY);
        const snapped = snapPoint(raw, snapToGrid, el.id);
        setDragState({
            mode,
            pointerId: e.pointerId,
            elementId: el.id,
            startX: snapped.x,
            startY: snapped.y,
            origElement: JSON.parse(JSON.stringify(el))
        });
        if (svgRef.current) {
            try { svgRef.current.setPointerCapture(e.pointerId); } catch {}
        }
    };

    // Export high-res PNG from SVG (clean, unzoomed full blueprint)
    const exportCanvasToPng = async (): Promise<string> => {
        return new Promise((resolve) => {
            const svgEl = svgRef.current;
            if (!svgEl) {
                resolve('');
                return;
            }
            const clone = svgEl.cloneNode(true) as SVGSVGElement;
            clone.querySelectorAll('[data-selection-ui="true"]').forEach(n => n.remove());
            clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
            clone.setAttribute('width', String(CANVAS_W));
            clone.setAttribute('height', String(CANVAS_H));
            clone.style.transform = '';

            const svgStr = new XMLSerializer().serializeToString(clone);
            const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(svgBlob);

            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = CANVAS_W;
                canvas.height = CANVAS_H;
                const ctx = canvas.getContext('2d');
                if (ctx) {
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
                    ctx.drawImage(img, 0, 0, CANVAS_W, CANVAS_H);
                    URL.revokeObjectURL(url);
                    resolve(canvas.toDataURL('image/png'));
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
        const prevSelected = selectedId;
        setSelectedId(null);
        setTimeout(async () => {
            const pngUrl = await exportCanvasToPng();
            const payload: FenceSketchData = {
                elements,
                notes: sketchNotes,
                updatedAt: new Date().toISOString(),
                summary: computeSketchSummary(elements)
            };
            onSave(payload, pngUrl);
            setSelectedId(prevSelected);
        }, 25);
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

    const handleDownloadPdf = async () => {
        const pngUrl = await exportCanvasToPng();
        if (!pngUrl) return;

        const doc = new jsPDF({ orientation: 'landscape', format: 'letter', unit: 'mm' });
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();

        // Coastal VA Fencing Header Band
        doc.setFillColor(10, 25, 47);
        doc.rect(0, 0, pageW, 24, 'F');
        doc.setFillColor(16, 185, 129);
        doc.rect(0, 24, pageW, 1.2, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.setTextColor(255, 255, 255);
        doc.text('COASTAL VA FENCING  —  SITE SKETCH & LAYOUT PLAN', 14, 12);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(16, 185, 129);
        doc.text('100% FULLY INSURED  •  FENCING LAYOUT, DEMO & MEASUREMENTS', 14, 18.5);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(203, 213, 225);
        doc.text(new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), pageW - 14, 12, { align: 'right' });

        // Client & Summary strip
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.rect(14, 28, pageW - 28, 14, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);
        doc.text(`CLIENT: ${clientName || 'N/A'}`, 18, 33.5);
        doc.text(`ADDRESS: ${projectAddress || 'N/A'}`, 18, 39);

        const summaryLine = `NEW FENCE: ${summary.newBuildLF + summary.demoAndBuildLF} LF   |   DEMO: ${summary.totalDemoLF} LF${summary.demoAndBuildLF > 0 ? ` (${summary.demoAndBuildLF} LF Replace)` : ''}   |   GATES: ${summary.singleGates} Sgl / ${summary.doubleGates} Dbl`;
        doc.setTextColor(5, 150, 105);
        doc.text(summaryLine, pageW - 18, 36.5, { align: 'right' });

        // Sketch Image
        const imgY = 45;
        const imgW = pageW - 28;
        const imgH = (imgW * CANVAS_H) / CANVAS_W;
        const maxH = pageH - 59;
        const finalH = Math.min(imgH, maxH);
        const finalW = (finalH * CANVAS_W) / CANVAS_H;
        const centeredX = (pageW - finalW) / 2;

        doc.setDrawColor(203, 213, 225);
        doc.rect(centeredX - 0.5, imgY - 0.5, finalW + 1, finalH + 1);
        doc.addImage(pngUrl, 'PNG', centeredX, imgY, finalW, finalH);

        if (sketchNotes.trim()) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8);
            doc.setTextColor(71, 85, 105);
            doc.text(`NOTES: ${sketchNotes.trim()}`, 14, pageH - 10, { maxWidth: pageW - 28 });
        }

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(148, 163, 184);
        doc.text('Coastal VA Fencing  •  100% Fully Insured  •  Chesapeake, VA', pageW / 2, pageH - 4.5, { align: 'center' });

        const safeName = (projectAddress || clientName || 'Fence-Lead').replace(/[\\/:*?"<>|]/g, '').trim();
        doc.save(`Fence Sketch - ${safeName}.pdf`);
    };

    const handleClearAll = () => {
        if (elements.length === 0) return;
        if (window.confirm('Clear the entire sketch canvas?')) {
            pushHistory([]);
            setSelectedId(null);
            setLastChainPoint(null);
        }
    };

    // Helper: render Fence Line with New / Demo Only / Demo + Construction dual visuals!
    const renderFenceElement = (el: FenceLineElement, isDraft = false) => {
        const mode = resolveWorkMode(el);
        const matKey: Exclude<FenceStyle, 'demo'> = el.style === 'demo' ? 'wood' : el.style;
        const matCfg = MATERIAL_STYLES[matKey];

        const isSelected = !isDraft && el.id === selectedId;
        const dx = el.x2 - el.x1;
        const dy = el.y2 - el.y1;
        const lenPx = Math.hypot(dx, dy);
        const midX = (el.x1 + el.x2) / 2;
        const midY = (el.y1 + el.y2) / 2;
        const angleDeg = Math.round(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360);

        // Unit normal vector for parallel dual-line rendering (Demo + Build)
        const nx = lenPx > 0 ? -dy / lenPx : 0;
        const ny = lenPx > 0 ? dx / lenPx : 0;

        // Main stroke color based on Work Mode
        const primaryColor = mode === 'demo'
            ? '#dc2626'
            : mode === 'demo_and_build'
                ? '#9333ea' // Distinct vibrant purple for Demo + New Construction!
                : matCfg.color;

        const postCount = Math.max(2, Math.floor(lenPx / 44) + 1);
        const posts: { x: number; y: number }[] = [];
        for (let i = 0; i < postCount; i++) {
            const t = postCount === 1 ? 0 : i / (postCount - 1);
            posts.push({ x: el.x1 + dx * t, y: el.y1 + dy * t });
        }

        // Build clean badge text
        const lenStr = el.lengthFt ? `${el.lengthFt}'` : '';
        const modeTag = mode === 'demo'
            ? 'DEMO'
            : mode === 'demo_and_build'
                ? `DEMO+${matCfg.short.toUpperCase()}`
                : matCfg.short;
        const badgeText = [lenStr, el.label || (lenStr ? modeTag : '')].filter(Boolean).join(' ');
        const badgeW = Math.max(54, badgeText.length * 6.9 + 16);

        return (
            <g
                key={el.id}
                onPointerDown={(e) => {
                    if (isDraft) return;
                    if (activeTool === 'select') {
                        startElementDrag(e, el, 'move');
                    }
                }}
                style={{ cursor: activeTool === 'select' ? 'move' : 'crosshair' }}
                opacity={isDraft ? 0.82 : 1}
            >
                {/* Wide touch-friendly hit target for iPad Pro */}
                <line x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2} stroke="transparent" strokeWidth={24} />

                {/* Selection Glow */}
                {isSelected && (
                    <line
                        data-selection-ui="true"
                        x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2}
                        stroke={mode === 'demo' ? '#ef4444' : mode === 'demo_and_build' ? '#a855f7' : '#10b981'}
                        strokeWidth={16}
                        strokeOpacity={0.22}
                        strokeLinecap="round"
                    />
                )}

                {/* MODE 1: DEMO + NEW CONSTRUCTION (DUAL COLOR PARALLEL LINE: Purple solid build + Red dashed demo trace) */}
                {mode === 'demo_and_build' ? (
                    <>
                        {/* Soft lavender halo */}
                        <line
                            x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2}
                            stroke="#e9d5ff"
                            strokeWidth={11}
                            strokeLinecap="round"
                        />
                        {/* Parallel Red Dashed Demolition Trace (offset +3.5px) */}
                        <line
                            x1={el.x1 + nx * 3.5} y1={el.y1 + ny * 3.5}
                            x2={el.x2 + nx * 3.5} y2={el.y2 + ny * 3.5}
                            stroke="#dc2626"
                            strokeWidth={2.4}
                            strokeDasharray="6 5"
                            strokeLinecap="round"
                        />
                        {/* Parallel Purple Solid New Construction Line (offset -2.2px) */}
                        <line
                            x1={el.x1 - nx * 2.2} y1={el.y1 - ny * 2.2}
                            x2={el.x2 - nx * 2.2} y2={el.y2 - ny * 2.2}
                            stroke="#9333ea"
                            strokeWidth={4.5}
                            strokeLinecap="round"
                        />
                    </>
                ) : mode === 'demo' ? (
                    <>
                        {/* MODE 2: DEMO ONLY (Red dashed + architectural X demolition markers) */}
                        <line
                            x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2}
                            stroke="#dc2626"
                            strokeWidth={3.8}
                            strokeDasharray="8 6"
                            strokeLinecap="round"
                        />
                        {posts.slice(1, -1).map((p, idx) => (
                            <g key={`x-${idx}`} stroke="#dc2626" strokeWidth={1.8} strokeLinecap="round">
                                <line x1={p.x - 4} y1={p.y - 4} x2={p.x + 4} y2={p.y + 4} />
                                <line x1={p.x + 4} y1={p.y - 4} x2={p.x - 4} y2={p.y + 4} />
                            </g>
                        ))}
                    </>
                ) : (
                    <>
                        {/* MODE 3: NEW CONSTRUCTION (Material color + posts) */}
                        <line
                            x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2}
                            stroke={matCfg.color}
                            strokeWidth={matCfg.strokeWidth}
                            strokeDasharray={matCfg.dash}
                            strokeLinecap="round"
                        />
                        {matKey === 'vinyl' && (
                            <line
                                x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2}
                                stroke="#e0f2fe"
                                strokeWidth={1.6}
                                strokeLinecap="round"
                            />
                        )}
                    </>
                )}

                {/* Fence Posts (for New & Demo+Build, and endpoints for Demo) */}
                {posts.map((p, idx) => {
                    const isEnd = idx === 0 || idx === posts.length - 1;
                    if (mode === 'demo' && !isEnd) return null;
                    const size = isEnd ? 8.5 : 5;
                    return (
                        <rect
                            key={idx}
                            x={p.x - size / 2}
                            y={p.y - size / 2}
                            width={size}
                            height={size}
                            rx={1.5}
                            fill={isEnd ? primaryColor : '#ffffff'}
                            stroke={primaryColor}
                            strokeWidth={isEnd ? 1.5 : 1.8}
                        />
                    );
                })}

                {/* Centered Measurement Badge (Tappable EVEN in draw mode to quickly modify in place!) */}
                {badgeText && lenPx > 25 && (
                    <g
                        transform={`translate(${midX}, ${midY})`}
                        onPointerDown={(e) => {
                            if (isDraft) return;
                            // Clicking the badge lets you immediately select & edit the line right in place!
                            e.stopPropagation();
                            setSelectedId(el.id);
                            if (activeTool === 'select') {
                                startElementDrag(e, el, 'move');
                            }
                        }}
                        style={{ cursor: 'pointer' }}
                    >
                        <rect
                            x={-badgeW / 2}
                            y={-12}
                            width={badgeW}
                            height={24}
                            rx={7}
                            fill={mode === 'demo_and_build' ? '#faf5ff' : mode === 'demo' ? '#fef2f2' : '#ffffff'}
                            stroke={primaryColor}
                            strokeWidth={isSelected ? 2.2 : 1.6}
                        />
                        <text
                            x={0}
                            y={4}
                            textAnchor="middle"
                            fontSize={11}
                            fontWeight="800"
                            fontFamily="system-ui, -apple-system, sans-serif"
                            fill={primaryColor}
                        >
                            {badgeText}
                        </text>
                    </g>
                )}

                {/* Live Angle HUD while actively drawing a fence line */}
                {isDraft && lenPx > 24 && (
                    <g data-selection-ui="true" transform={`translate(${el.x2 + 16}, ${el.y2 - 16})`}>
                        <rect x={-2} y={-13} width={78} height={20} rx={6} fill="#0f172a" fillOpacity={0.92} />
                        <text x={37} y={0.5} textAnchor="middle" fontSize={10} fontWeight="800" fill="#34d399" fontFamily="system-ui, sans-serif">
                            {el.lengthFt || 0}' • {angleDeg}°
                        </text>
                    </g>
                )}

                {/* Large Touch-Friendly Endpoint Handles when selected (works on iPad Pro even without switching tool!) */}
                {isSelected && (
                    <g data-selection-ui="true">
                        <circle
                            cx={el.x1} cy={el.y1} r={18}
                            fill="transparent"
                            style={{ cursor: 'grab' }}
                            onPointerDown={(e) => startElementDrag(e, el, 'endpoint1', true)}
                        />
                        <circle
                            cx={el.x1} cy={el.y1} r={9.5}
                            fill="#ffffff" stroke={primaryColor} strokeWidth={3.5}
                            pointerEvents="none"
                        />
                        <circle
                            cx={el.x2} cy={el.y2} r={18}
                            fill="transparent"
                            style={{ cursor: 'grab' }}
                            onPointerDown={(e) => startElementDrag(e, el, 'endpoint2', true)}
                        />
                        <circle
                            cx={el.x2} cy={el.y2} r={9.5}
                            fill="#ffffff" stroke={primaryColor} strokeWidth={3.5}
                            pointerEvents="none"
                        />
                    </g>
                )}
            </g>
        );
    };

    const renderBoxElement = (el: BoxElement, isDraft = false) => {
        const isSelected = !isDraft && el.id === selectedId;
        return (
            <g
                key={el.id}
                onPointerDown={(e) => !isDraft && startElementDrag(e, el, 'move')}
                style={{ cursor: activeTool === 'select' ? 'move' : 'crosshair' }}
                opacity={isDraft ? 0.72 : 1}
            >
                <rect
                    x={el.x} y={el.y} width={el.width} height={el.height}
                    rx={el.preset === 'pool' ? 14 : 3}
                    fill={el.fillColor}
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
                        fontWeight="800"
                        letterSpacing="0.06em"
                        fontFamily="system-ui, -apple-system, sans-serif"
                        fill={el.strokeColor}
                    >
                        {el.label}
                    </text>
                )}
                {isSelected && (
                    <g data-selection-ui="true">
                        <rect
                            x={el.x - 2} y={el.y - 2} width={el.width + 4} height={el.height + 4}
                            fill="none" stroke="#10b981" strokeWidth={1.6} strokeDasharray="4 4"
                        />
                        <circle
                            cx={el.x + el.width} cy={el.y + el.height} r={20}
                            fill="transparent"
                            style={{ cursor: 'nwse-resize' }}
                            onPointerDown={(e) => startElementDrag(e, el, 'resize', true)}
                        />
                        <rect
                            x={el.x + el.width - 9} y={el.y + el.height - 9} width={18} height={18} rx={4}
                            fill="#10b981" stroke="#ffffff" strokeWidth={2.5}
                            pointerEvents="none"
                        />
                    </g>
                )}
            </g>
        );
    };

    const renderGateElement = (el: GateElement) => {
        const isSelected = el.id === selectedId;
        const isDouble = el.gateType === 'double';
        const span = isDouble ? 78 : 46;
        const half = span / 2;
        const leaf = isDouble ? half : span;
        const dir = el.flip ? -1 : 1;

        return (
            <g
                key={el.id}
                transform={`translate(${el.x}, ${el.y}) rotate(${el.rotation})`}
                onPointerDown={(e) => startElementDrag(e, el, 'move')}
                style={{ cursor: activeTool === 'select' ? 'move' : 'crosshair' }}
            >
                <rect x={-half - 14} y={-leaf - 14} width={span + 28} height={leaf * 2 + 28} fill="transparent" />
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
                        <path
                            d={`M ${-half} ${dir * leaf} A ${leaf} ${leaf} 0 0 ${dir > 0 ? 0 : 1} 0 0`}
                            fill="#10b981" fillOpacity={0.12} stroke="#059669" strokeWidth={1.6} strokeDasharray="4 3"
                        />
                        <line x1={half} y1={0} x2={half} y2={dir * leaf} stroke="#059669" strokeWidth={3.4} strokeLinecap="round" />
                        <path
                            d={`M ${half} ${dir * leaf} A ${leaf} ${leaf} 0 0 ${dir > 0 ? 1 : 0} 0 0`}
                            fill="#10b981" fillOpacity={0.12} stroke="#059669" strokeWidth={1.6} strokeDasharray="4 3"
                        />
                    </>
                ) : (
                    <>
                        <line x1={-half} y1={0} x2={-half} y2={dir * leaf} stroke="#059669" strokeWidth={3.4} strokeLinecap="round" />
                        <path
                            d={`M ${-half} ${dir * leaf} A ${leaf} ${leaf} 0 0 ${dir > 0 ? 0 : 1} ${half} 0`}
                            fill="#10b981" fillOpacity={0.14} stroke="#059669" strokeWidth={1.6} strokeDasharray="4 3"
                        />
                    </>
                )}

                <g transform={`translate(0, ${dir > 0 ? -17 : 21}) rotate(${-el.rotation})`}>
                    <rect
                        x={isDouble ? -35 : -27} y={-9.5}
                        width={isDouble ? 70 : 54} height={19} rx={5}
                        fill="#ecfdf5" stroke="#059669" strokeWidth={1.4}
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
    };

    const renderTextElement = (el: TextElement) => {
        const isSelected = el.id === selectedId;
        const approxW = Math.max(48, el.text.length * (el.fontSize * 0.64) + 20);
        const approxH = el.fontSize + 14;

        return (
            <g
                key={el.id}
                transform={`translate(${el.x}, ${el.y})`}
                onPointerDown={(e) => startElementDrag(e, el, 'move')}
                style={{ cursor: activeTool === 'select' ? 'move' : 'crosshair' }}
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
                <text
                    x={0} y={el.fontSize * 0.35} textAnchor="middle"
                    fontSize={el.fontSize} fontWeight="800"
                    fontFamily="system-ui, -apple-system, sans-serif" fill={el.color}
                >
                    {el.text || 'Label'}
                </text>
            </g>
        );
    };

    const renderFreehandElement = (el: FreehandElement, isDraft = false) => {
        if (el.points.length < 2) return null;
        const isSelected = !isDraft && el.id === selectedId;
        const d = el.points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
        return (
            <g
                key={el.id}
                onPointerDown={(e) => !isDraft && startElementDrag(e, el, 'move')}
                style={{ cursor: activeTool === 'select' ? 'move' : 'crosshair' }}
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
        ...elements.filter(e => e.kind === 'freehand'),
        ...elements.filter(e => e.kind === 'fence'),
        ...elements.filter(e => e.kind === 'gate'),
        ...elements.filter(e => e.kind === 'text')
    ];

    const totalNewBuildDisplay = Math.round((summary.newBuildLF + summary.demoAndBuildLF) * 10) / 10;

    return (
        <div
            className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[70] flex items-center justify-center p-0 lg:p-3 select-none"
            style={{ height: '100dvh', width: '100vw', WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
        >
            <div className="bg-slate-900 w-full h-full lg:max-w-[1440px] lg:h-[96dvh] lg:rounded-3xl shadow-2xl lg:border border-slate-700/80 overflow-hidden flex flex-col">
                {/* ── MODERN GLASS HEADER (COMPACT FOR IPAD PRO) ── */}
                <div className="bg-[#071326] text-white px-3.5 md:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-emerald-500/40 shrink-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div className="bg-gradient-to-br from-emerald-500/25 to-teal-500/20 border border-emerald-400/40 p-2 rounded-xl text-emerald-400 shrink-0">
                            <ShieldCheck className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h3 className="font-black text-xs md:text-sm uppercase tracking-wider truncate">
                                    Fencing CAD Studio
                                </h3>
                                <span className="hidden sm:inline-flex bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[9px] font-black px-2 py-0.5 rounded-full uppercase">
                                    Coastal VA Fencing
                                </span>
                            </div>
                            <p className="text-[10px] md:text-[11px] text-slate-400 font-medium truncate">
                                {clientName || 'New Fencing Lead'}{projectAddress ? ` • ${projectAddress}` : ''}
                            </p>
                        </div>
                    </div>

                    {/* Live Dual-Status Totals Pill (New Build + Demo + Gates) */}
                    <div className="flex flex-wrap items-center gap-2 bg-slate-900/90 border border-slate-700/80 px-3 py-1.5 rounded-2xl text-[11px]">
                        <div className="flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-emerald-400" />
                            <span className="text-slate-400 font-bold uppercase text-[9px]">Build:</span>
                            <span className="text-emerald-400 font-black">{totalNewBuildDisplay} LF</span>
                        </div>
                        <span className="text-slate-700">|</span>
                        <div className="flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-red-500" />
                            <span className="text-slate-400 font-bold uppercase text-[9px]">Demo:</span>
                            <span className="text-rose-400 font-black">{summary.totalDemoLF} LF</span>
                        </div>
                        {summary.demoAndBuildLF > 0 && (
                            <>
                                <span className="text-slate-700">|</span>
                                <div className="flex items-center gap-1">
                                    <span className="w-2 h-2 rounded-full bg-purple-400" />
                                    <span className="text-purple-300 font-black">{summary.demoAndBuildLF} LF Replace</span>
                                </div>
                            </>
                        )}
                        <span className="text-slate-700">|</span>
                        <div className="flex items-center gap-1.5">
                            <span className="text-slate-400 font-bold uppercase text-[9px]">Gates:</span>
                            <span className="text-white font-black">{summary.singleGates}S / {summary.doubleGates}D</span>
                        </div>
                    </div>

                    {/* Primary Save & Export Actions */}
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={handleDownloadPng}
                            className="bg-slate-800 hover:bg-slate-700 active:scale-95 text-slate-200 px-3 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1 border border-slate-700 min-h-[38px]"
                            title="Download PNG"
                        >
                            <Download className="w-3.5 h-3.5 text-emerald-400" />
                            <span className="hidden sm:inline">PNG</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleDownloadPdf}
                            className="bg-slate-800 hover:bg-slate-700 active:scale-95 text-slate-200 px-3 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1 border border-slate-700 min-h-[38px]"
                            title="Export PDF"
                        >
                            <FileText className="w-3.5 h-3.5 text-cyan-400" />
                            <span className="hidden sm:inline">PDF</span>
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveSketch}
                            className="bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 active:scale-95 text-slate-950 px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 min-h-[38px]"
                        >
                            <Save className="w-4 h-4" /> Save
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

                {/* ── MAIN WORKSPACE: LEFT IPAD TOOL RAIL + CENTER CANVAS ── */}
                <div className="flex-1 flex flex-col md:flex-row overflow-hidden bg-slate-100 relative">
                    {/* ── TOUCH-FRIENDLY TOOL RAIL (Left Sidebar on iPad Pro/Desktop, Horizontal Scroll Strip on small portrait) ── */}
                    <div className="bg-white/95 backdrop-blur-xl border-b md:border-b-0 md:border-r border-slate-200 p-2 flex md:flex-col items-center gap-1.5 overflow-x-auto md:overflow-y-auto shrink-0 z-20 shadow-sm">
                        {[
                            { id: 'select' as ToolType, icon: MousePointer2, label: 'Select' },
                            { id: 'pan' as ToolType, icon: Hand, label: 'Pan' },
                            { id: 'fence' as ToolType, icon: Minus, label: 'Fence' },
                            { id: 'box' as ToolType, icon: Square, label: 'House' },
                            { id: 'gate_single' as ToolType, icon: DoorOpen, label: '1x Gate' },
                            { id: 'gate_double' as ToolType, icon: Columns2, label: '2x Gate' },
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
                                    }}
                                    className={`min-w-[54px] min-h-[48px] md:w-[66px] md:min-h-[54px] px-2 py-1.5 rounded-2xl flex flex-col items-center justify-center gap-1 text-[10px] font-extrabold transition-all active:scale-95 border ${
                                        active
                                            ? 'bg-emerald-600 text-white border-emerald-700 shadow-md shadow-emerald-600/25'
                                            : 'bg-slate-50 text-slate-600 border-slate-200/80 hover:bg-slate-100'
                                    }`}
                                >
                                    <Icon className="w-4 h-4" />
                                    <span className="leading-none">{tool.label}</span>
                                </button>
                            );
                        })}

                        <div className="w-px h-8 md:w-10 md:h-px bg-slate-200 my-0.5 shrink-0" />

                        {/* CAD Precision & Apple Pencil Quick Toggles */}
                        <button
                            type="button"
                            onClick={() => setApplePencilOnly(p => !p)}
                            className={`min-w-[54px] min-h-[46px] md:w-[66px] px-1.5 py-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-black border transition-all active:scale-95 ${
                                applePencilOnly
                                    ? 'bg-indigo-600 text-white border-indigo-700 shadow-md'
                                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                            }`}
                            title="Apple Pencil Mode: Stylus draws, fingers pan & zoom"
                        >
                            <PenLine className="w-3.5 h-3.5" />
                            <span className="leading-tight text-center">Pencil</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setOrthoSnap(o => !o)}
                            className={`min-w-[54px] min-h-[46px] md:w-[66px] px-1.5 py-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-black border transition-all active:scale-95 ${
                                orthoSnap
                                    ? 'bg-slate-900 text-emerald-400 border-slate-800 shadow-sm'
                                    : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                            }`}
                            title="Auto-snap angles to 0° / 45° / 90°"
                        >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span className="leading-tight">90°/45°</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setSnapToGrid(s => !s)}
                            className={`min-w-[54px] min-h-[46px] md:w-[66px] px-1.5 py-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-black border transition-all active:scale-95 ${
                                snapToGrid
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                    : 'bg-slate-50 text-slate-500 border-slate-200'
                            }`}
                            title="Snap to Grid & Corners"
                        >
                            <Magnet className="w-3.5 h-3.5" />
                            <span>Snap</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setChainDraw(c => !c);
                                setLastChainPoint(null);
                            }}
                            className={`min-w-[54px] min-h-[46px] md:w-[66px] px-1.5 py-1.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[9px] font-black border transition-all active:scale-95 ${
                                chainDraw
                                    ? 'bg-cyan-600 text-white border-cyan-700 shadow-sm'
                                    : 'bg-slate-50 text-slate-500 border-slate-200'
                            }`}
                            title="Continuous Perimeter Chain Mode"
                        >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Chain</span>
                        </button>

                        <div className="w-px h-8 md:w-10 md:h-px bg-slate-200 my-0.5 shrink-0" />

                        <div className="flex md:flex-col gap-1 shrink-0">
                            <button
                                type="button"
                                onClick={handleUndo}
                                disabled={historyIndex === 0}
                                className="w-10 h-10 md:w-[66px] md:h-9 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35 flex items-center justify-center active:scale-95"
                                title="Undo"
                            >
                                <Undo2 className="w-4 h-4" />
                            </button>
                            <button
                                type="button"
                                onClick={handleRedo}
                                disabled={historyIndex >= history.length - 1}
                                className="w-10 h-10 md:w-[66px] md:h-9 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35 flex items-center justify-center active:scale-95"
                                title="Redo"
                            >
                                <Redo2 className="w-4 h-4" />
                            </button>
                            <button
                                type="button"
                                onClick={handleClearAll}
                                className="w-10 h-10 md:w-[66px] md:h-9 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 flex items-center justify-center active:scale-95"
                                title="Clear All"
                            >
                                <Eraser className="w-4 h-4" />
                            </button>
                        </div>
                    </div>

                    {/* ── RIGHT CANVAS AREA WITH FLOATING MODERN SUB-BAR & INSPECTOR ── */}
                    <div className="flex-1 flex flex-col overflow-hidden relative">
                        {/* CONTEXTUAL TOP SUB-BAR (Work Mode + Material OR Selected Element Quick Editor) */}
                        <div className="bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 min-h-[52px] z-10 shrink-0">
                            {/* WHEN DRAWING FENCE (AND NOTHING SELECTED): SHOW WORK MODE (NEW / DEMO / DEMO+BUILD) + MATERIAL */}
                            {!selectedElement && activeTool === 'fence' && (
                                <div className="flex flex-wrap items-center gap-2 w-full justify-between">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[10px] font-black uppercase text-slate-400 mr-0.5">Action:</span>
                                        <button
                                            type="button"
                                            onClick={() => setActiveWorkMode('new')}
                                            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border transition-all active:scale-95 ${
                                                activeWorkMode === 'new'
                                                    ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm'
                                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                            }`}
                                        >
                                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-300 border border-white/60" />
                                            New Build
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setActiveWorkMode('demo')}
                                            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border transition-all active:scale-95 ${
                                                activeWorkMode === 'demo'
                                                    ? 'bg-red-600 text-white border-red-700 shadow-sm'
                                                    : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                            }`}
                                        >
                                            <Hammer className="w-3.5 h-3.5" />
                                            Demo Only
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setActiveWorkMode('demo_and_build')}
                                            className={`px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border transition-all active:scale-95 ${
                                                activeWorkMode === 'demo_and_build'
                                                    ? 'bg-gradient-to-r from-purple-600 to-fuchsia-600 text-white border-purple-700 shadow-md shadow-purple-500/20'
                                                    : 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100'
                                            }`}
                                        >
                                            <RefreshCw className="w-3.5 h-3.5" />
                                            Demo + Construction
                                        </button>
                                    </div>

                                    {activeWorkMode !== 'demo' && (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-[10px] font-black uppercase text-slate-400">Material:</span>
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
                                                    <span className="w-3 h-1.5 rounded-full" style={{ backgroundColor: MATERIAL_STYLES[mat].color }} />
                                                    {MATERIAL_STYLES[mat].name}
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            {!selectedElement && activeTool === 'box' && (
                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                    <span className="text-[10px] font-black uppercase text-slate-400">Structure:</span>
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

                            {!selectedElement && (activeTool === 'gate_single' || activeTool === 'gate_double') && (
                                <div className="text-xs text-emerald-700 font-bold flex items-center gap-2">
                                    <Plus className="w-4 h-4" />
                                    Tap on any fence line to auto-align and drop a {activeTool === 'gate_double' ? 'Double Gate (10ft)' : 'Single Gate (4ft)'}.
                                </div>
                            )}

                            {!selectedElement && (activeTool === 'text' || activeTool === 'freehand') && (
                                <div className="flex flex-wrap items-center gap-2 text-xs">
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
                                <div className="text-xs text-slate-500 font-medium flex flex-wrap items-center gap-2">
                                    {activeTool === 'pan'
                                        ? 'Drag to pan the blueprint. Pinch with 2 fingers on iPad Pro to zoom in/out.'
                                        : 'Tap any line, label, box, or gate to edit length, switch between New / Demo / Demo+Build, split, or move corners.'}
                                </div>
                            )}

                            {/* ── SELECTED ELEMENT PRECISION INSPECTOR (IN-PLACE DEMO & BUILD EDITING!) ── */}
                            {selectedElement && (
                                <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                                    <div className="flex flex-wrap items-center gap-2 text-xs">
                                        {selectedElement.kind === 'fence' && (() => {
                                            const curMode = resolveWorkMode(selectedElement);
                                            const curVal = parseFloat(selectedElement.lengthFt) || 0;
                                            return (
                                                <>
                                                    {/* 1-TAP WORK MODE SWITCHER RIGHT IN PLACE */}
                                                    <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 gap-1">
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
                                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all active:scale-95 ${
                                                                    curMode === m
                                                                        ? m === 'demo'
                                                                            ? 'bg-red-600 text-white shadow'
                                                                            : m === 'demo_and_build'
                                                                                ? 'bg-purple-600 text-white shadow'
                                                                                : 'bg-emerald-600 text-white shadow'
                                                                        : 'text-slate-600 hover:bg-white'
                                                                }`}
                                                            >
                                                                {WORK_MODE_META[m].label}
                                                            </button>
                                                        ))}
                                                    </div>

                                                    {/* IPAD-FRIENDLY NUMERIC FOOTAGE + NUDGE BUTTONS */}
                                                    <div className="flex items-center gap-1 bg-emerald-50/70 border border-emerald-300 rounded-xl px-1.5 py-0.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, lengthFt: String(Math.max(1, curVal - 1)) } : el, true)}
                                                            className="w-7 h-7 rounded-lg bg-white hover:bg-emerald-100 text-slate-700 font-black text-sm border border-emerald-200 active:scale-90"
                                                        >
                                                            −
                                                        </button>
                                                        <input
                                                            ref={lengthInputRef}
                                                            type="text"
                                                            inputMode="decimal"
                                                            value={selectedElement.lengthFt}
                                                            onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, lengthFt: e.target.value.replace(/[^0-9.]/g, '') } : el, true)}
                                                            className="w-14 bg-transparent text-center text-xs font-black text-slate-900 outline-none"
                                                            placeholder="LF"
                                                        />
                                                        <span className="text-[10px] font-black text-emerald-700 pr-0.5">LF</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, lengthFt: String(curVal + 1) } : el, true)}
                                                            className="w-7 h-7 rounded-lg bg-white hover:bg-emerald-100 text-slate-700 font-black text-sm border border-emerald-200 active:scale-90"
                                                        >
                                                            +
                                                        </button>
                                                    </div>

                                                    {/* MATERIAL PICKER (for New or Demo+Build) */}
                                                    {curMode !== 'demo' && (
                                                        <select
                                                            value={selectedElement.style === 'demo' ? 'wood' : selectedElement.style}
                                                            onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, style: e.target.value as FenceStyle } : el, true)}
                                                            className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 outline-none"
                                                        >
                                                            {(Object.keys(MATERIAL_STYLES) as Exclude<FenceStyle, 'demo'>[]).map(st => (
                                                                <option key={st} value={st}>{MATERIAL_STYLES[st].name}</option>
                                                            ))}
                                                        </select>
                                                    )}

                                                    {/* SPLIT LINE BUTTON (Break demo/build line into 2 editable segments!) */}
                                                    <button
                                                        type="button"
                                                        onClick={() => handleSplitFenceLine(selectedElement)}
                                                        className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-extrabold flex items-center gap-1 active:scale-95"
                                                        title="Split this line into 2 connected segments"
                                                    >
                                                        <Scissors className="w-3.5 h-3.5" /> Split Line
                                                    </button>

                                                    <input
                                                        type="text"
                                                        value={selectedElement.label || ''}
                                                        onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, label: e.target.value } : el, true)}
                                                        className="w-28 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 outline-none"
                                                        placeholder="Note (6ft)..."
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
                                                    className="w-36 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-extrabold text-slate-800 outline-none"
                                                />
                                                <div className="flex flex-wrap items-center gap-1">
                                                    {(Object.keys(BOX_PRESETS) as BoxPreset[]).map(pr => (
                                                        <button
                                                            key={pr}
                                                            type="button"
                                                            onClick={() => updateElement(selectedElement.id, el => el.kind === 'box' ? {
                                                                ...el,
                                                                preset: pr,
                                                                label: BOX_PRESETS[pr].label,
                                                                fillColor: BOX_PRESETS[pr].fill,
                                                                strokeColor: BOX_PRESETS[pr].stroke
                                                            } : el, true)}
                                                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border ${selectedElement.preset === pr ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-600 border-slate-200'}`}
                                                        >
                                                            {BOX_PRESETS[pr].label}
                                                        </button>
                                                    ))}
                                                </div>
                                            </>
                                        )}

                                        {selectedElement.kind === 'gate' && (
                                            <>
                                                <div className="flex items-center gap-1.5">
                                                    <label className="text-[11px] font-bold text-slate-500">Width:</label>
                                                    <input
                                                        type="text"
                                                        inputMode="decimal"
                                                        value={selectedElement.widthFt}
                                                        onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'gate' ? { ...el, widthFt: e.target.value } : el, true)}
                                                        className="w-16 bg-emerald-50 border-2 border-emerald-400 rounded-xl px-2 py-1 text-xs font-black text-slate-800 outline-none text-center"
                                                    />
                                                    <span className="text-[10px] font-bold text-slate-400">ft</span>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => updateElement(selectedElement.id, el => el.kind === 'gate' ? { ...el, rotation: (el.rotation + 45) % 360 } : el, true)}
                                                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold flex items-center gap-1 border border-slate-200 active:scale-95"
                                                >
                                                    <RotateCw className="w-3.5 h-3.5" /> +45° ({selectedElement.rotation}°)
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => updateElement(selectedElement.id, el => el.kind === 'gate' ? { ...el, rotation: (el.rotation + 90) % 360 } : el, true)}
                                                    className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold border border-slate-200 active:scale-95"
                                                >
                                                    +90°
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

                                        {selectedElement.kind === 'text' && (
                                            <>
                                                <input
                                                    ref={textInputRef}
                                                    type="text"
                                                    value={selectedElement.text}
                                                    onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'text' ? { ...el, text: e.target.value } : el, true)}
                                                    className="w-44 bg-emerald-50 border-2 border-emerald-400 rounded-xl px-2.5 py-1.5 text-xs font-black text-slate-800 outline-none"
                                                    placeholder="Value / Note"
                                                />
                                                <div className="flex items-center gap-1">
                                                    {TEXT_COLORS.map(c => (
                                                        <button
                                                            key={c.value}
                                                            type="button"
                                                            onClick={() => updateElement(selectedElement.id, el => el.kind === 'text' ? { ...el, color: c.value } : el, true)}
                                                            className={`w-6 h-6 rounded-full border-2 ${selectedElement.color === c.value ? 'border-emerald-500 scale-110' : 'border-slate-200'}`}
                                                            style={{ backgroundColor: c.value }}
                                                        />
                                                    ))}
                                                </div>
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
                                                <button
                                                    type="button"
                                                    onClick={() => updateElement(selectedElement.id, el => el.kind === 'text' ? { ...el, hasBadge: !el.hasBadge } : el, true)}
                                                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold border ${selectedElement.hasBadge ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200'}`}
                                                >
                                                    Frame
                                                </button>
                                            </>
                                        )}
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => setSelectedId(null)}
                                            className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-black flex items-center gap-1 active:scale-95"
                                        >
                                            <Check className="w-3.5 h-3.5" /> Done
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                pushHistory(elements.filter(e => e.id !== selectedElement.id));
                                                setSelectedId(null);
                                            }}
                                            className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-black flex items-center gap-1 active:scale-95"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" /> Delete
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* ── INTERACTIVE ZOOM/PAN BLUEPRINT VIEWPORT ── */}
                        <div
                            ref={containerRef}
                            onWheel={handleWheel}
                            className="flex-1 bg-slate-200/80 overflow-hidden relative flex items-center justify-center touch-none"
                            style={{ touchAction: 'none' }}
                        >
                            <div
                                className="w-full h-full flex items-center justify-center p-2 md:p-3"
                                style={{
                                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                                    transformOrigin: 'center center',
                                    transition: dragState?.mode === 'pan' || pinchStartRef.current ? 'none' : 'transform 80ms ease-out'
                                }}
                            >
                                <div className="w-full h-full max-w-[1200px] max-h-[760px] aspect-[1200/760] bg-white rounded-2xl shadow-xl border-2 border-slate-300/90 overflow-hidden">
                                    <svg
                                        ref={svgRef}
                                        viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
                                        className="w-full h-full select-none touch-none block"
                                        style={{
                                            cursor: activeTool === 'pan' ? 'grab' : activeTool === 'select' ? 'default' : 'crosshair',
                                            touchAction: 'none'
                                        }}
                                        onPointerDown={handleCanvasPointerDown}
                                        onPointerMove={handleCanvasPointerMove}
                                        onPointerUp={handleCanvasPointerUp}
                                        onPointerCancel={handleCanvasPointerUp}
                                    >
                                        <defs>
                                            <pattern id="minorGridPro" width={GRID_SIZE} height={GRID_SIZE} patternUnits="userSpaceOnUse">
                                                <path d={`M ${GRID_SIZE} 0 L 0 0 0 ${GRID_SIZE}`} fill="none" stroke="#e2e8f0" strokeWidth="0.7" />
                                            </pattern>
                                            <pattern id="majorGridPro" width={GRID_SIZE * 5} height={GRID_SIZE * 5} patternUnits="userSpaceOnUse">
                                                <rect width={GRID_SIZE * 5} height={GRID_SIZE * 5} fill="url(#minorGridPro)" />
                                                <path d={`M ${GRID_SIZE * 5} 0 L 0 0 0 ${GRID_SIZE * 5}`} fill="none" stroke="#cbd5e1" strokeWidth="1.2" />
                                            </pattern>
                                        </defs>

                                        {/* Canvas Background */}
                                        <rect
                                            data-canvas-bg="true"
                                            width={CANVAS_W}
                                            height={CANVAS_H}
                                            fill={showGrid ? 'url(#majorGridPro)' : '#ffffff'}
                                        />

                                        {/* Blueprint Border */}
                                        <rect
                                            data-canvas-bg="true"
                                            x={8} y={8} width={CANVAS_W - 16} height={CANVAS_H - 16}
                                            fill="none" stroke="#94a3b8" strokeWidth={1.2} rx={4} pointerEvents="none"
                                        />

                                        {/* Compass Rose */}
                                        <g transform={`translate(${CANVAS_W - 44}, 42)`} pointerEvents="none" opacity={0.78}>
                                            <circle cx={0} cy={0} r={18} fill="#ffffff" fillOpacity={0.9} stroke="#94a3b8" strokeWidth={1.2} />
                                            <polygon points="0,-13 4,2 0,-1 -4,2" fill="#0f172a" />
                                            <polygon points="0,13 4,-2 0,1 -4,-2" fill="#cbd5e1" />
                                            <text x={0} y={-20} textAnchor="middle" fontSize={9.5} fontWeight="900" fill="#0f172a" fontFamily="system-ui, sans-serif">N</text>
                                        </g>

                                        {/* Scale Legend */}
                                        <g transform={`translate(22, ${CANVAS_H - 20})`} pointerEvents="none" opacity={0.85}>
                                            <rect x={0} y={-14} width={225} height={20} rx={5} fill="#ffffff" fillOpacity={0.92} stroke="#e2e8f0" />
                                            <text x={9} y={-1} fontSize={9.5} fontWeight="700" fill="#475569" fontFamily="system-ui, sans-serif">
                                                COASTAL VA FENCING • 1 Grid ≈ 5 FT
                                            </text>
                                        </g>

                                        {/* Updated Legend (Includes Demo Only & Demo + Construction Dual Color!) */}
                                        <g transform={`translate(${CANVAS_W - 525}, ${CANVAS_H - 20})`} pointerEvents="none" opacity={0.95}>
                                            <rect x={0} y={-14} width={505} height={20} rx={5} fill="#ffffff" fillOpacity={0.94} stroke="#e2e8f0" />
                                            {(Object.keys(MATERIAL_STYLES) as Exclude<FenceStyle, 'demo'>[]).map((st, idx) => (
                                                <g key={st} transform={`translate(${10 + idx * 66}, -4)`}>
                                                    <line x1={0} y1={0} x2={14} y2={0} stroke={MATERIAL_STYLES[st].color} strokeWidth={3} strokeDasharray={MATERIAL_STYLES[st].dash} />
                                                    <text x={18} y={3} fontSize={8.5} fontWeight="700" fill="#334155" fontFamily="system-ui, sans-serif">
                                                        {MATERIAL_STYLES[st].short}
                                                    </text>
                                                </g>
                                            ))}
                                            {/* Demo Only Legend */}
                                            <g transform="translate(278, -4)">
                                                <line x1={0} y1={0} x2={16} y2={0} stroke="#dc2626" strokeWidth={3} strokeDasharray="4 3" />
                                                <text x={20} y={3} fontSize={8.5} fontWeight="800" fill="#dc2626" fontFamily="system-ui, sans-serif">
                                                    Demo Only
                                                </text>
                                            </g>
                                            {/* Demo + Build Dual Legend */}
                                            <g transform="translate(375, -4)">
                                                <line x1={0} y1={-1.5} x2={18} y2={-1.5} stroke="#9333ea" strokeWidth={3} />
                                                <line x1={0} y1={2} x2={18} y2={2} stroke="#dc2626" strokeWidth={1.8} strokeDasharray="3 2" />
                                                <text x={22} y={3} fontSize={8.5} fontWeight="800" fill="#7e22ce" fontFamily="system-ui, sans-serif">
                                                    Demo + Build
                                                </text>
                                            </g>
                                        </g>

                                        {/* Elements */}
                                        {orderedElements.map(el => {
                                            if (el.kind === 'fence') return renderFenceElement(el);
                                            if (el.kind === 'box') return renderBoxElement(el);
                                            if (el.kind === 'gate') return renderGateElement(el);
                                            if (el.kind === 'text') return renderTextElement(el);
                                            if (el.kind === 'freehand') return renderFreehandElement(el);
                                            return null;
                                        })}

                                        {/* Draft Element */}
                                        {draftElement && (
                                            <>
                                                {draftElement.kind === 'fence' && renderFenceElement(draftElement, true)}
                                                {draftElement.kind === 'box' && renderBoxElement(draftElement, true)}
                                                {draftElement.kind === 'freehand' && renderFreehandElement(draftElement, true)}
                                            </>
                                        )}

                                        {/* Active Chain Anchor Indicator */}
                                        {chainDraw && lastChainPoint && activeTool === 'fence' && (
                                            <g data-selection-ui="true" pointerEvents="none">
                                                <circle cx={lastChainPoint.x} cy={lastChainPoint.y} r={12} fill="#06b6d4" fillOpacity={0.2} stroke="#0891b2" strokeWidth={2} strokeDasharray="3 2" />
                                                <circle cx={lastChainPoint.x} cy={lastChainPoint.y} r={4} fill="#0891b2" />
                                            </g>
                                        )}

                                        {/* Magnetic Node Snap Ring */}
                                        {snapIndicator && (
                                            <g data-selection-ui="true" pointerEvents="none">
                                                <circle cx={snapIndicator.x} cy={snapIndicator.y} r={14} fill="#10b981" fillOpacity={0.22} stroke="#059669" strokeWidth={2.5} />
                                                <circle cx={snapIndicator.x} cy={snapIndicator.y} r={3.5} fill="#059669" />
                                            </g>
                                        )}
                                    </svg>
                                </div>
                            </div>

                            {/* FLOATING BOTTOM-RIGHT ZOOM & GRID PILL (APPLE FREEFORM STYLE) */}
                            <div className="absolute bottom-3 right-3 flex items-center gap-1 bg-slate-900/90 backdrop-blur-md text-white px-2 py-1.5 rounded-2xl shadow-xl border border-slate-700/80 z-20">
                                <button
                                    type="button"
                                    onClick={() => handleZoomBy(-0.2)}
                                    className="w-8 h-8 rounded-xl hover:bg-white/10 flex items-center justify-center active:scale-90"
                                    title="Zoom Out"
                                >
                                    <ZoomOut className="w-4 h-4" />
                                </button>
                                <button
                                    type="button"
                                    onClick={handleResetView}
                                    className="px-2 h-8 rounded-xl hover:bg-white/10 text-[11px] font-black tabular-nums"
                                    title="Reset Zoom & Pan"
                                >
                                    {Math.round(zoom * 100)}%
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleZoomBy(0.2)}
                                    className="w-8 h-8 rounded-xl hover:bg-white/10 flex items-center justify-center active:scale-90"
                                    title="Zoom In"
                                >
                                    <ZoomIn className="w-4 h-4" />
                                </button>
                                <div className="w-px h-5 bg-slate-700 mx-0.5" />
                                <button
                                    type="button"
                                    onClick={handleResetView}
                                    className="w-8 h-8 rounded-xl hover:bg-white/10 flex items-center justify-center active:scale-90"
                                    title="Fit Canvas"
                                >
                                    <Maximize2 className="w-3.5 h-3.5 text-emerald-400" />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowGrid(g => !g)}
                                    className={`w-8 h-8 rounded-xl flex items-center justify-center active:scale-90 ${showGrid ? 'bg-emerald-500/20 text-emerald-300' : 'hover:bg-white/10 text-slate-400'}`}
                                    title="Toggle Grid"
                                >
                                    <Grid className="w-3.5 h-3.5" />
                                </button>
                            </div>
                        </div>

                        {/* ── COMPACT FOOTER NOTES BAR ── */}
                        <div className="bg-white border-t border-slate-200 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
                            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
                                <Compass className="w-4 h-4 text-emerald-600 shrink-0" />
                                <input
                                    type="text"
                                    value={sketchNotes}
                                    onChange={(e) => setSketchNotes(e.target.value)}
                                    placeholder="Site sketch notes (slope, dog-ear 6ft pine, neighbor tie-in, demo haul-away)..."
                                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-emerald-400"
                                />
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={onClose}
                                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold active:scale-95"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSaveSketch}
                                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md active:scale-95"
                                >
                                    <Save className="w-4 h-4" /> Save Sketch
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default FenceSketchModal;
