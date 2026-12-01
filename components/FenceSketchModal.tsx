import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
    X, MousePointer2, Minus, Square, DoorOpen, Columns2, Type, Pencil,
    Trash2, Undo2, Redo2, Grid, Download, FileText, Save, RotateCw,
    FlipHorizontal, Eraser, Compass, ShieldCheck, Check, Plus
} from 'lucide-react';
import { jsPDF } from 'jspdf';

export type FenceStyle = 'wood' | 'vinyl' | 'chainlink' | 'aluminum' | 'demo';

export interface FenceLineElement {
    id: string;
    kind: 'fence';
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    style: FenceStyle;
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
        totalLF: number;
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

type ToolType = 'select' | 'fence' | 'box' | 'gate_single' | 'gate_double' | 'text' | 'freehand';

const CANVAS_W = 1100;
const CANVAS_H = 680;
const GRID_SIZE = 20;

const FENCE_STYLES: Record<FenceStyle, { name: string; short: string; color: string; strokeWidth: number; dash?: string }> = {
    wood: { name: 'Wood Fence', short: 'Wood', color: '#b45309', strokeWidth: 5 },
    vinyl: { name: 'Vinyl Fence', short: 'Vinyl', color: '#0284c7', strokeWidth: 5 },
    chainlink: { name: 'Chain Link', short: 'Chain Link', color: '#475569', strokeWidth: 4, dash: '8 4' },
    aluminum: { name: 'Aluminum', short: 'Aluminum', color: '#0f172a', strokeWidth: 4.5 },
    demo: { name: 'Demo / Existing', short: 'Demo', color: '#dc2626', strokeWidth: 3.5, dash: '6 6' }
};

const BOX_PRESETS: Record<BoxPreset, { label: string; fill: string; stroke: string; defW: number; defH: number }> = {
    house: { label: 'HOUSE', fill: '#e2e8f0', stroke: '#1e293b', defW: 200, defH: 130 },
    garage: { label: 'GARAGE', fill: '#f1f5f9', stroke: '#334155', defW: 120, defH: 90 },
    shed: { label: 'SHED', fill: '#fef3c7', stroke: '#92400e', defW: 80, defH: 60 },
    deck: { label: 'DECK / PATIO', fill: '#ffedd5', stroke: '#c2410c', defW: 130, defH: 70 },
    pool: { label: 'POOL', fill: '#cffafe', stroke: '#0891b2', defW: 140, defH: 80 },
    driveway: { label: 'DRIVEWAY', fill: '#e5e7eb', stroke: '#64748b', defW: 110, defH: 140 },
    custom: { label: 'AREA', fill: '#f8fafc', stroke: '#0f766e', defW: 120, defH: 90 }
};

const TEXT_COLORS = [
    { name: 'Dark', value: '#0f172a' },
    { name: 'Emerald', value: '#059669' },
    { name: 'Red', value: '#dc2626' },
    { name: 'Blue', value: '#0284c7' },
    { name: 'Amber', value: '#b45309' }
];

const uid = () => Math.random().toString(36).substring(2, 10);

export const computeSketchSummary = (elements: SketchElement[]) => {
    let totalLF = 0;
    let singleGates = 0;
    let doubleGates = 0;
    let fenceSegments = 0;

    elements.forEach(el => {
        if (el.kind === 'fence') {
            fenceSegments++;
            const val = parseFloat(el.lengthFt);
            if (!isNaN(val) && val > 0) totalLF += val;
        } else if (el.kind === 'gate') {
            if (el.gateType === 'single') singleGates++;
            else doubleGates++;
        }
    });

    return {
        totalLF: Math.round(totalLF * 10) / 10,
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
    const lengthInputRef = useRef<HTMLInputElement | null>(null);
    const textInputRef = useRef<HTMLInputElement | null>(null);

    const [elements, setElements] = useState<SketchElement[]>(initialData?.elements || []);
    const [history, setHistory] = useState<SketchElement[][]>([initialData?.elements || []]);
    const [historyIndex, setHistoryIndex] = useState(0);
    const [sketchNotes, setSketchNotes] = useState(initialData?.notes || '');

    const [activeTool, setActiveTool] = useState<ToolType>('fence');
    const [activeFenceStyle, setActiveFenceStyle] = useState<FenceStyle>('wood');
    const [activeBoxPreset, setActiveBoxPreset] = useState<BoxPreset>('house');
    const [activeTextColor, setActiveTextColor] = useState<string>('#0f172a');
    const [snapToGrid, setSnapToGrid] = useState(true);
    const [showGrid, setShowGrid] = useState(true);

    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [draftElement, setDraftElement] = useState<SketchElement | null>(null);

    // Dragging / Resizing / Endpoint editing state
    const [dragState, setDragState] = useState<{
        mode: 'move' | 'endpoint1' | 'endpoint2' | 'resize' | 'draw_fence' | 'draw_box' | 'draw_freehand';
        elementId?: string;
        startX: number;
        startY: number;
        origElement?: SketchElement;
    } | null>(null);

    // Re-sync when opening modal with new initialData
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
        }
    }, [isOpen, initialData]);

    const pushHistory = (nextElements: SketchElement[]) => {
        const sliced = history.slice(0, historyIndex + 1);
        const updated = [...sliced, nextElements];
        setHistory(updated);
        setHistoryIndex(updated.length - 1);
        setElements(nextElements);
    };

    const handleUndo = () => {
        if (historyIndex > 0) {
            const nextIdx = historyIndex - 1;
            setHistoryIndex(nextIdx);
            setElements(history[nextIdx]);
            setSelectedId(null);
        }
    };

    const handleRedo = () => {
        if (historyIndex < history.length - 1) {
            const nextIdx = historyIndex + 1;
            setHistoryIndex(nextIdx);
            setElements(history[nextIdx]);
            setSelectedId(null);
        }
    };

    const selectedElement = useMemo(
        () => elements.find(e => e.id === selectedId) || null,
        [elements, selectedId]
    );

    const summary = useMemo(() => computeSketchSummary(elements), [elements]);

    // Keyboard shortcuts (Delete, Ctrl+Z, Ctrl+Y, Escape)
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
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, selectedId, elements, historyIndex, history]);

    if (!isOpen) return null;

    // Convert pointer client coords to SVG viewBox coords
    const getSvgPoint = (e: React.PointerEvent<SVGSVGElement | Element>, allowSnap = true) => {
        const svg = svgRef.current;
        if (!svg) return { x: 0, y: 0 };
        const rect = svg.getBoundingClientRect();
        let x = ((e.clientX - rect.left) / rect.width) * CANVAS_W;
        let y = ((e.clientY - rect.top) / rect.height) * CANVAS_H;
        x = Math.max(0, Math.min(CANVAS_W, x));
        y = Math.max(0, Math.min(CANVAS_H, y));
        if (snapToGrid && allowSnap) {
            x = Math.round(x / (GRID_SIZE / 2)) * (GRID_SIZE / 2);
            y = Math.round(y / (GRID_SIZE / 2)) * (GRID_SIZE / 2);
        }
        return { x, y };
    };

    const updateElement = (id: string, updater: (el: SketchElement) => SketchElement, recordHistory = false) => {
        const next = elements.map(el => (el.id === id ? updater(el) : el));
        if (recordHistory) {
            pushHistory(next);
        } else {
            setElements(next);
        }
    };

    const handleCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
        if (e.button !== 0) return;
        const pt = getSvgPoint(e, activeTool !== 'freehand');

        if (activeTool === 'select') {
            // Clicking empty background deselects
            if (e.target === svgRef.current || (e.target as HTMLElement).dataset?.canvasBg === 'true') {
                setSelectedId(null);
            }
            return;
        }

        if (activeTool === 'fence') {
            const newFence: FenceLineElement = {
                id: uid(),
                kind: 'fence',
                x1: pt.x,
                y1: pt.y,
                x2: pt.x,
                y2: pt.y,
                style: activeFenceStyle,
                lengthFt: '',
                label: ''
            };
            setDraftElement(newFence);
            setDragState({ mode: 'draw_fence', startX: pt.x, startY: pt.y });
            (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
            return;
        }

        if (activeTool === 'box') {
            const preset = BOX_PRESETS[activeBoxPreset];
            const newBox: BoxElement = {
                id: uid(),
                kind: 'box',
                x: pt.x,
                y: pt.y,
                width: 0,
                height: 0,
                label: preset.label,
                preset: activeBoxPreset,
                fillColor: preset.fill,
                strokeColor: preset.stroke
            };
            setDraftElement(newBox);
            setDragState({ mode: 'draw_box', startX: pt.x, startY: pt.y });
            (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
            return;
        }

        if (activeTool === 'gate_single' || activeTool === 'gate_double') {
            const isDouble = activeTool === 'gate_double';
            const newGate: GateElement = {
                id: uid(),
                kind: 'gate',
                x: pt.x,
                y: pt.y,
                gateType: isDouble ? 'double' : 'single',
                widthFt: isDouble ? '10' : '4',
                rotation: 0,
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
                x: pt.x,
                y: pt.y,
                text: 'Value / Note',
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
            }, 30);
            return;
        }

        if (activeTool === 'freehand') {
            const rawPt = getSvgPoint(e, false);
            const newPath: FreehandElement = {
                id: uid(),
                kind: 'freehand',
                points: [rawPt],
                color: activeTextColor,
                strokeWidth: 2.5
            };
            setDraftElement(newPath);
            setDragState({ mode: 'draw_freehand', startX: rawPt.x, startY: rawPt.y });
            (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
        }
    };

    const handleCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
        if (!dragState) return;
        const pt = getSvgPoint(e, dragState.mode !== 'draw_freehand');

        if (dragState.mode === 'draw_fence' && draftElement && draftElement.kind === 'fence') {
            // Optional orthogonal angle snap when holding Shift
            let x2 = pt.x;
            let y2 = pt.y;
            if (e.shiftKey) {
                const dx = Math.abs(x2 - draftElement.x1);
                const dy = Math.abs(y2 - draftElement.y1);
                if (dx > dy) y2 = draftElement.y1;
                else x2 = draftElement.x1;
            }
            const distPx = Math.hypot(x2 - draftElement.x1, y2 - draftElement.y1);
            // Approx scale: 4px = 1ft (20px grid = 5ft)
            const estFt = Math.max(1, Math.round(distPx / 4));
            setDraftElement({
                ...draftElement,
                x2,
                y2,
                lengthFt: distPx > 12 ? String(estFt) : ''
            });
            return;
        }

        if (dragState.mode === 'draw_box' && draftElement && draftElement.kind === 'box') {
            const x = Math.min(dragState.startX, pt.x);
            const y = Math.min(dragState.startY, pt.y);
            const width = Math.abs(pt.x - dragState.startX);
            const height = Math.abs(pt.y - dragState.startY);
            setDraftElement({ ...draftElement, x, y, width, height });
            return;
        }

        if (dragState.mode === 'draw_freehand' && draftElement && draftElement.kind === 'freehand') {
            const rawPt = getSvgPoint(e, false);
            const last = draftElement.points[draftElement.points.length - 1];
            if (!last || Math.hypot(rawPt.x - last.x, rawPt.y - last.y) > 3) {
                setDraftElement({
                    ...draftElement,
                    points: [...draftElement.points, rawPt]
                });
            }
            return;
        }

        if (dragState.mode === 'move' && dragState.elementId && dragState.origElement) {
            const dx = pt.x - dragState.startX;
            const dy = pt.y - dragState.startY;
            const orig = dragState.origElement;
            updateElement(dragState.elementId, () => {
                if (orig.kind === 'fence') {
                    return { ...orig, x1: orig.x1 + dx, y1: orig.y1 + dy, x2: orig.x2 + dx, y2: orig.y2 + dy };
                }
                if (orig.kind === 'box') {
                    return { ...orig, x: orig.x + dx, y: orig.y + dy };
                }
                if (orig.kind === 'gate' || orig.kind === 'text') {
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
            let nx = pt.x;
            let ny = pt.y;
            if (e.shiftKey) {
                const anchorX = dragState.mode === 'endpoint1' ? orig.x2 : orig.x1;
                const anchorY = dragState.mode === 'endpoint1' ? orig.y2 : orig.y1;
                if (Math.abs(nx - anchorX) > Math.abs(ny - anchorY)) ny = anchorY;
                else nx = anchorX;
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
            const newW = Math.max(30, pt.x - orig.x);
            const newH = Math.max(30, pt.y - orig.y);
            updateElement(dragState.elementId, (el) => {
                if (el.kind !== 'box') return el;
                return { ...el, width: newW, height: newH };
            }, false);
        }
    };

    const handleCanvasPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
        if (!dragState) return;
        try {
            if ((e.currentTarget as SVGSVGElement).hasPointerCapture(e.pointerId)) {
                (e.currentTarget as SVGSVGElement).releasePointerCapture(e.pointerId);
            }
        } catch {}

        if (dragState.mode === 'draw_fence' && draftElement && draftElement.kind === 'fence') {
            const dist = Math.hypot(draftElement.x2 - draftElement.x1, draftElement.y2 - draftElement.y1);
            if (dist >= 15) {
                pushHistory([...elements, draftElement]);
                setSelectedId(draftElement.id);
                setTimeout(() => {
                    lengthInputRef.current?.focus();
                    lengthInputRef.current?.select();
                }, 30);
            }
            setDraftElement(null);
            setDragState(null);
            return;
        }

        if (dragState.mode === 'draw_box' && draftElement && draftElement.kind === 'box') {
            let finalBox = draftElement;
            // If user just clicked without dragging, stamp default size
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

    const startElementDrag = (e: React.PointerEvent, el: SketchElement, mode: 'move' | 'endpoint1' | 'endpoint2' | 'resize' = 'move') => {
        if (activeTool !== 'select') return;
        e.stopPropagation();
        setSelectedId(el.id);
        const pt = getSvgPoint(e as any, true);
        setDragState({
            mode,
            elementId: el.id,
            startX: pt.x,
            startY: pt.y,
            origElement: JSON.parse(JSON.stringify(el))
        });
        if (svgRef.current) {
            svgRef.current.setPointerCapture(e.pointerId);
        }
    };

    // Rasterize SVG to crisp PNG Data URL (for preview, download, and PDF)
    const exportCanvasToPng = async (): Promise<string> => {
        return new Promise((resolve) => {
            const svgEl = svgRef.current;
            if (!svgEl) {
                resolve('');
                return;
            }
            // Clone SVG and remove selection handles
            const clone = svgEl.cloneNode(true) as SVGSVGElement;
            clone.querySelectorAll('[data-selection-ui="true"]').forEach(n => n.remove());
            clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
            clone.setAttribute('width', String(CANVAS_W));
            clone.setAttribute('height', String(CANVAS_H));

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
        // Wait a tick for selection handles to clear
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
        }, 20);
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
        doc.text('100% FULLY INSURED  •  FENCING LAYOUT & MEASUREMENTS', 14, 18.5);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(203, 213, 225);
        doc.text(new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), pageW - 14, 12, { align: 'right' });

        // Client & Summary strip
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.rect(14, 29, pageW - 28, 13, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);
        doc.text(`CLIENT: ${clientName || 'N/A'}`, 18, 34.5);
        doc.text(`ADDRESS: ${projectAddress || 'N/A'}`, 18, 39.5);

        doc.setTextColor(5, 150, 105);
        doc.text(
            `TOTAL FENCE: ${summary.totalLF} LF   |   SINGLE GATES: ${summary.singleGates}   |   DOUBLE GATES: ${summary.doubleGates}   |   RUNS: ${summary.fenceSegments}`,
            pageW - 18,
            37,
            { align: 'right' }
        );

        // Sketch Image
        const imgX = 14;
        const imgY = 45;
        const imgW = pageW - 28;
        const imgH = (imgW * CANVAS_H) / CANVAS_W;
        const maxH = pageH - 60;
        const finalH = Math.min(imgH, maxH);
        const finalW = (finalH * CANVAS_W) / CANVAS_H;
        const centeredX = (pageW - finalW) / 2;

        doc.setDrawColor(203, 213, 225);
        doc.rect(centeredX - 0.5, imgY - 0.5, finalW + 1, finalH + 1);
        doc.addImage(pngUrl, 'PNG', centeredX, imgY, finalW, finalH);

        // Notes / Footer
        if (sketchNotes.trim()) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8);
            doc.setTextColor(71, 85, 105);
            doc.text(`NOTES: ${sketchNotes.trim()}`, 14, pageH - 11, { maxWidth: pageW - 28 });
        }

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(148, 163, 184);
        doc.text('Coastal VA Fencing  •  100% Fully Insured  •  Chesapeake, VA', pageW / 2, pageH - 5, { align: 'center' });

        const safeName = (projectAddress || clientName || 'Fence-Lead').replace(/[\\/:*?"<>|]/g, '').trim();
        doc.save(`Fence Sketch - ${safeName}.pdf`);
    };

    const handleClearAll = () => {
        if (elements.length === 0) return;
        if (window.confirm('Clear the entire sketch canvas?')) {
            pushHistory([]);
            setSelectedId(null);
        }
    };

    // Helper: render Fence Line with posts and centered dimension badge
    const renderFenceElement = (el: FenceLineElement, isDraft = false) => {
        const styleCfg = FENCE_STYLES[el.style];
        const isSelected = !isDraft && el.id === selectedId;
        const dx = el.x2 - el.x1;
        const dy = el.y2 - el.y1;
        const lenPx = Math.hypot(dx, dy);
        const midX = (el.x1 + el.x2) / 2;
        const midY = (el.y1 + el.y2) / 2;

        // Calculate post ticks every ~40px along the line
        const postCount = Math.max(2, Math.floor(lenPx / 42) + 1);
        const posts: { x: number; y: number }[] = [];
        for (let i = 0; i < postCount; i++) {
            const t = postCount === 1 ? 0 : i / (postCount - 1);
            posts.push({ x: el.x1 + dx * t, y: el.y1 + dy * t });
        }

        const badgeText = [
            el.lengthFt ? `${el.lengthFt}'` : '',
            el.label ? el.label : (el.lengthFt ? styleCfg.short : '')
        ].filter(Boolean).join(' ');

        const badgeW = Math.max(46, badgeText.length * 7.2 + 14);

        return (
            <g
                key={el.id}
                onPointerDown={(e) => !isDraft && startElementDrag(e, el, 'move')}
                style={{ cursor: activeTool === 'select' ? 'move' : 'crosshair' }}
                opacity={isDraft ? 0.78 : 1}
            >
                {/* Wide invisible hit target */}
                <line x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2} stroke="transparent" strokeWidth={18} />

                {/* Selection highlight glow */}
                {isSelected && (
                    <line
                        data-selection-ui="true"
                        x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2}
                        stroke="#10b981"
                        strokeWidth={styleCfg.strokeWidth + 8}
                        strokeOpacity={0.28}
                        strokeLinecap="round"
                    />
                )}

                {/* Main fence stroke */}
                <line
                    x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2}
                    stroke={styleCfg.color}
                    strokeWidth={styleCfg.strokeWidth}
                    strokeDasharray={styleCfg.dash}
                    strokeLinecap="round"
                />

                {/* Double-line accent for vinyl */}
                {el.style === 'vinyl' && (
                    <line
                        x1={el.x1} y1={el.y1} x2={el.x2} y2={el.y2}
                        stroke="#e0f2fe"
                        strokeWidth={1.6}
                        strokeLinecap="round"
                    />
                )}

                {/* Fence posts along run */}
                {posts.map((p, idx) => {
                    const isEnd = idx === 0 || idx === posts.length - 1;
                    const size = isEnd ? 8 : 5;
                    return (
                        <rect
                            key={idx}
                            x={p.x - size / 2}
                            y={p.y - size / 2}
                            width={size}
                            height={size}
                            rx={1}
                            fill={isEnd ? styleCfg.color : '#ffffff'}
                            stroke={styleCfg.color}
                            strokeWidth={isEnd ? 1.5 : 1.8}
                        />
                    );
                })}

                {/* Centered Measurement Label Pill */}
                {badgeText && lenPx > 25 && (
                    <g transform={`translate(${midX}, ${midY})`}>
                        <rect
                            x={-badgeW / 2}
                            y={-11}
                            width={badgeW}
                            height={22}
                            rx={6}
                            fill="#ffffff"
                            stroke={styleCfg.color}
                            strokeWidth={1.6}
                        />
                        <text
                            x={0}
                            y={4}
                            textAnchor="middle"
                            fontSize={11.5}
                            fontWeight="800"
                            fontFamily="system-ui, -apple-system, sans-serif"
                            fill={styleCfg.color}
                        >
                            {badgeText}
                        </text>
                    </g>
                )}

                {/* Draggable Endpoint Handles when selected */}
                {isSelected && (
                    <g data-selection-ui="true">
                        <circle
                            cx={el.x1} cy={el.y1} r={8}
                            fill="#ffffff" stroke="#10b981" strokeWidth={3}
                            style={{ cursor: 'grab' }}
                            onPointerDown={(e) => startElementDrag(e, el, 'endpoint1')}
                        />
                        <circle
                            cx={el.x2} cy={el.y2} r={8}
                            fill="#ffffff" stroke="#10b981" strokeWidth={3}
                            style={{ cursor: 'grab' }}
                            onPointerDown={(e) => startElementDrag(e, el, 'endpoint2')}
                        />
                    </g>
                )}
            </g>
        );
    };

    // Helper: render House / Structure / Box
    const renderBoxElement = (el: BoxElement, isDraft = false) => {
        const isSelected = !isDraft && el.id === selectedId;
        return (
            <g
                key={el.id}
                onPointerDown={(e) => !isDraft && startElementDrag(e, el, 'move')}
                style={{ cursor: activeTool === 'select' ? 'move' : 'crosshair' }}
                opacity={isDraft ? 0.7 : 1}
            >
                <rect
                    x={el.x}
                    y={el.y}
                    width={el.width}
                    height={el.height}
                    rx={el.preset === 'pool' ? 14 : 3}
                    fill={el.fillColor}
                    stroke={isSelected ? '#10b981' : el.strokeColor}
                    strokeWidth={isSelected ? 3 : 2.2}
                />

                {/* Architectural hip roof ridge lines for House */}
                {el.preset === 'house' && el.width > 50 && el.height > 40 && (
                    <g stroke="#94a3b8" strokeWidth={1} strokeDasharray="4 3" opacity={0.75}>
                        <line x1={el.x} y1={el.y} x2={el.x + Math.min(el.width * 0.25, 35)} y2={el.y + el.height / 2} />
                        <line x1={el.x} y1={el.y + el.height} x2={el.x + Math.min(el.width * 0.25, 35)} y2={el.y + el.height / 2} />
                        <line x1={el.x + el.width} y1={el.y} x2={el.x + el.width - Math.min(el.width * 0.25, 35)} y2={el.y + el.height / 2} />
                        <line x1={el.x + el.width} y1={el.y + el.height} x2={el.x + el.width - Math.min(el.width * 0.25, 35)} y2={el.y + el.height / 2} />
                        <line
                            x1={el.x + Math.min(el.width * 0.25, 35)}
                            y1={el.y + el.height / 2}
                            x2={el.x + el.width - Math.min(el.width * 0.25, 35)}
                            y2={el.y + el.height / 2}
                        />
                    </g>
                )}

                {/* Subtle plank lines for Deck */}
                {el.preset === 'deck' && el.height > 24 && (
                    <g stroke="#fdba74" strokeWidth={1}>
                        {Array.from({ length: Math.floor(el.height / 12) }).map((_, i) => (
                            <line key={i} x1={el.x + 2} y1={el.y + (i + 1) * 12} x2={el.x + el.width - 2} y2={el.y + (i + 1) * 12} />
                        ))}
                    </g>
                )}

                {/* Centered Label */}
                {el.width > 30 && el.height > 20 && (
                    <text
                        x={el.x + el.width / 2}
                        y={el.y + el.height / 2 + 4}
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

                {/* Resize Handle when selected */}
                {isSelected && (
                    <g data-selection-ui="true">
                        <rect
                            x={el.x - 2}
                            y={el.y - 2}
                            width={el.width + 4}
                            height={el.height + 4}
                            fill="none"
                            stroke="#10b981"
                            strokeWidth={1.5}
                            strokeDasharray="4 4"
                        />
                        <rect
                            x={el.x + el.width - 7}
                            y={el.y + el.height - 7}
                            width={14}
                            height={14}
                            rx={3}
                            fill="#10b981"
                            stroke="#ffffff"
                            strokeWidth={2}
                            style={{ cursor: 'nwse-resize' }}
                            onPointerDown={(e) => startElementDrag(e, el, 'resize')}
                        />
                    </g>
                )}
            </g>
        );
    };

    // Helper: render Architectural Single or Double Gate
    const renderGateElement = (el: GateElement) => {
        const isSelected = el.id === selectedId;
        const isDouble = el.gateType === 'double';
        const span = isDouble ? 76 : 44;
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
                {/* Invisible hit box */}
                <rect x={-half - 10} y={-leaf - 10} width={span + 20} height={leaf * 2 + 20} fill="transparent" />

                {/* Selection Ring */}
                {isSelected && (
                    <rect
                        data-selection-ui="true"
                        x={-half - 6}
                        y={dir > 0 ? -12 : -leaf - 6}
                        width={span + 12}
                        height={leaf + 24}
                        rx={6}
                        fill="#10b981"
                        fillOpacity={0.1}
                        stroke="#10b981"
                        strokeWidth={1.6}
                        strokeDasharray="4 3"
                    />
                )}

                {/* White knockout bar so gate visually breaks any fence line behind it */}
                <line x1={-half + 2} y1={0} x2={half - 2} y2={0} stroke="#ffffff" strokeWidth={10} />

                {/* Dashed threshold line */}
                <line x1={-half} y1={0} x2={half} y2={0} stroke="#94a3b8" strokeWidth={1.2} strokeDasharray="3 3" />

                {/* Gate Posts */}
                <rect x={-half - 4.5} y={-4.5} width={9} height={9} rx={1.5} fill="#059669" stroke="#064e3b" strokeWidth={1.5} />
                <rect x={half - 4.5} y={-4.5} width={9} height={9} rx={1.5} fill="#059669" stroke="#064e3b" strokeWidth={1.5} />

                {isDouble ? (
                    <>
                        {/* Left leaf & arc */}
                        <line x1={-half} y1={0} x2={-half} y2={dir * leaf} stroke="#059669" strokeWidth={3.2} strokeLinecap="round" />
                        <path
                            d={`M ${-half} ${dir * leaf} A ${leaf} ${leaf} 0 0 ${dir > 0 ? 0 : 1} 0 0`}
                            fill="#10b981"
                            fillOpacity={0.12}
                            stroke="#059669"
                            strokeWidth={1.5}
                            strokeDasharray="4 3"
                        />
                        {/* Right leaf & arc */}
                        <line x1={half} y1={0} x2={half} y2={dir * leaf} stroke="#059669" strokeWidth={3.2} strokeLinecap="round" />
                        <path
                            d={`M ${half} ${dir * leaf} A ${leaf} ${leaf} 0 0 ${dir > 0 ? 1 : 0} 0 0`}
                            fill="#10b981"
                            fillOpacity={0.12}
                            stroke="#059669"
                            strokeWidth={1.5}
                            strokeDasharray="4 3"
                        />
                    </>
                ) : (
                    <>
                        {/* Single leaf & swing arc */}
                        <line x1={-half} y1={0} x2={-half} y2={dir * leaf} stroke="#059669" strokeWidth={3.2} strokeLinecap="round" />
                        <path
                            d={`M ${-half} ${dir * leaf} A ${leaf} ${leaf} 0 0 ${dir > 0 ? 0 : 1} ${half} 0`}
                            fill="#10b981"
                            fillOpacity={0.14}
                            stroke="#059669"
                            strokeWidth={1.5}
                            strokeDasharray="4 3"
                        />
                    </>
                )}

                {/* Gate Width Label (counter-rotated for easy reading) */}
                <g transform={`translate(0, ${dir > 0 ? -16 : 20}) rotate(${-el.rotation})`}>
                    <rect
                        x={isDouble ? -34 : -26}
                        y={-9}
                        width={isDouble ? 68 : 52}
                        height={18}
                        rx={5}
                        fill="#ecfdf5"
                        stroke="#059669"
                        strokeWidth={1.3}
                    />
                    <text
                        x={0}
                        y={3.5}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight="800"
                        fontFamily="system-ui, -apple-system, sans-serif"
                        fill="#065f46"
                    >
                        {el.widthFt}' {isDouble ? 'DBL GATE' : 'GATE'}
                    </text>
                </g>
            </g>
        );
    };

    // Helper: render Text / Value Annotation
    const renderTextElement = (el: TextElement) => {
        const isSelected = el.id === selectedId;
        const approxW = Math.max(44, el.text.length * (el.fontSize * 0.62) + 18);
        const approxH = el.fontSize + 12;

        return (
            <g
                key={el.id}
                transform={`translate(${el.x}, ${el.y})`}
                onPointerDown={(e) => startElementDrag(e, el, 'move')}
                style={{ cursor: activeTool === 'select' ? 'move' : 'crosshair' }}
            >
                {(el.hasBadge || isSelected) && (
                    <rect
                        x={-approxW / 2}
                        y={-approxH / 2}
                        width={approxW}
                        height={approxH}
                        rx={6}
                        fill={el.hasBadge ? '#ffffff' : 'transparent'}
                        stroke={isSelected ? '#10b981' : (el.hasBadge ? el.color : 'transparent')}
                        strokeWidth={isSelected ? 2 : 1.4}
                        strokeDasharray={!el.hasBadge && isSelected ? '4 3' : undefined}
                    />
                )}
                <text
                    x={0}
                    y={el.fontSize * 0.35}
                    textAnchor="middle"
                    fontSize={el.fontSize}
                    fontWeight="800"
                    fontFamily="system-ui, -apple-system, sans-serif"
                    fill={el.color}
                >
                    {el.text || 'Label'}
                </text>
            </g>
        );
    };

    // Helper: render Freehand stroke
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
                <path d={d} fill="none" stroke="transparent" strokeWidth={14} />
                {isSelected && (
                    <path data-selection-ui="true" d={d} fill="none" stroke="#10b981" strokeWidth={el.strokeWidth + 6} strokeOpacity={0.3} strokeLinecap="round" strokeLinejoin="round" />
                )}
                <path d={d} fill="none" stroke={el.color} strokeWidth={el.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
            </g>
        );
    };

    // Layer order: boxes on bottom, freehand, fences, gates, text on top
    const orderedElements = [
        ...elements.filter(e => e.kind === 'box'),
        ...elements.filter(e => e.kind === 'freehand'),
        ...elements.filter(e => e.kind === 'fence'),
        ...elements.filter(e => e.kind === 'gate'),
        ...elements.filter(e => e.kind === 'text')
    ];

    return (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-[70] flex items-center justify-center p-2 md:p-4">
            <div className="bg-white w-full max-w-[1320px] h-[94vh] rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col">
                {/* ── HEADER BAR ── */}
                <div className="bg-[#0a192f] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b-2 border-emerald-500">
                    <div className="flex items-center gap-3">
                        <div className="bg-emerald-500/20 border border-emerald-400/40 p-2 rounded-xl text-emerald-400">
                            <ShieldCheck className="w-5 h-5" />
                        </div>
                        <div>
                            <div className="flex items-center gap-2">
                                <h3 className="font-black text-sm md:text-base uppercase tracking-wider">
                                    Fencing Layout & Sketch Pad
                                </h3>
                                <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-black px-2 py-0.5 rounded-full uppercase">
                                    Coastal VA Fencing
                                </span>
                            </div>
                            <p className="text-[11px] text-slate-400 font-medium">
                                {clientName || 'New Fencing Lead'}{projectAddress ? ` • ${projectAddress}` : ''}
                            </p>
                        </div>
                    </div>

                    {/* Live Measurements Pill Bar */}
                    <div className="flex flex-wrap items-center gap-2 bg-slate-900/80 border border-slate-700/80 px-3.5 py-1.5 rounded-2xl text-xs">
                        <div className="flex items-center gap-1.5">
                            <span className="text-slate-400 text-[10px] font-bold uppercase">Total Fence:</span>
                            <span className="text-emerald-400 font-black">{summary.totalLF} LF</span>
                        </div>
                        <span className="text-slate-700">|</span>
                        <div className="flex items-center gap-1.5">
                            <span className="text-slate-400 text-[10px] font-bold uppercase">Single Gates:</span>
                            <span className="text-white font-black">{summary.singleGates}</span>
                        </div>
                        <span className="text-slate-700">|</span>
                        <div className="flex items-center gap-1.5">
                            <span className="text-slate-400 text-[10px] font-bold uppercase">Double Gates:</span>
                            <span className="text-white font-black">{summary.doubleGates}</span>
                        </div>
                    </div>

                    {/* Top Right Actions */}
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={handleDownloadPng}
                            className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border border-slate-700 transition-all"
                            title="Download PNG Image"
                        >
                            <Download className="w-3.5 h-3.5 text-emerald-400" /> PNG
                        </button>
                        <button
                            type="button"
                            onClick={handleDownloadPdf}
                            className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border border-slate-700 transition-all"
                            title="Export Branded Sketch PDF"
                        >
                            <FileText className="w-3.5 h-3.5 text-cyan-400" /> PDF
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveSketch}
                            className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-emerald-500/20 transition-all"
                        >
                            <Save className="w-4 h-4" /> Save Sketch
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-2 hover:bg-white/10 rounded-xl text-slate-400 hover:text-white transition-all"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                {/* ── MAIN TOOLBAR & CONTEXTUAL PROPERTIES BAR ── */}
                <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                    {/* Primary Tools */}
                    <div className="flex flex-wrap items-center gap-1.5">
                        {[
                            { id: 'select' as ToolType, icon: MousePointer2, label: 'Select / Move' },
                            { id: 'fence' as ToolType, icon: Minus, label: 'Fence Line' },
                            { id: 'box' as ToolType, icon: Square, label: 'House / Box' },
                            { id: 'gate_single' as ToolType, icon: DoorOpen, label: 'Single Gate' },
                            { id: 'gate_double' as ToolType, icon: Columns2, label: 'Double Gate' },
                            { id: 'text' as ToolType, icon: Type, label: 'Text / Value' },
                            { id: 'freehand' as ToolType, icon: Pencil, label: 'Free Draw' }
                        ].map(tool => {
                            const Icon = tool.icon;
                            const active = activeTool === tool.id;
                            return (
                                <button
                                    key={tool.id}
                                    type="button"
                                    onClick={() => setActiveTool(tool.id)}
                                    className={`px-3 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 transition-all border ${
                                        active
                                            ? 'bg-emerald-600 text-white border-emerald-700 shadow-md shadow-emerald-600/20'
                                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                                    }`}
                                >
                                    <Icon className="w-3.5 h-3.5" />
                                    <span>{tool.label}</span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Canvas Utility Controls */}
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={handleUndo}
                            disabled={historyIndex === 0}
                            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                            title="Undo (Ctrl+Z)"
                        >
                            <Undo2 className="w-4 h-4" />
                        </button>
                        <button
                            type="button"
                            onClick={handleRedo}
                            disabled={historyIndex >= history.length - 1}
                            className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-35"
                            title="Redo (Ctrl+Y)"
                        >
                            <Redo2 className="w-4 h-4" />
                        </button>
                        <button
                            type="button"
                            onClick={() => setSnapToGrid(s => !s)}
                            className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border flex items-center gap-1 transition-all ${
                                snapToGrid
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                    : 'bg-white text-slate-500 border-slate-200'
                            }`}
                            title="Snap to Grid"
                        >
                            <Grid className="w-3.5 h-3.5" /> Snap
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowGrid(g => !g)}
                            className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition-all ${
                                showGrid
                                    ? 'bg-slate-800 text-white border-slate-800'
                                    : 'bg-white text-slate-500 border-slate-200'
                            }`}
                        >
                            Grid
                        </button>
                        <button
                            type="button"
                            onClick={handleClearAll}
                            className="px-2.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-bold flex items-center gap-1"
                            title="Clear Canvas"
                        >
                            <Eraser className="w-3.5 h-3.5" /> Clear
                        </button>
                    </div>
                </div>

                {/* ── CONTEXTUAL OPTIONS / SELECTED ELEMENT INSPECTOR ── */}
                <div className="bg-white border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-3 min-h-[48px]">
                    {/* Mode-specific creation presets */}
                    {!selectedElement && activeTool === 'fence' && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-[10px] font-black uppercase text-slate-400">Fence Type:</span>
                            {(Object.keys(FENCE_STYLES) as FenceStyle[]).map(st => (
                                <button
                                    key={st}
                                    type="button"
                                    onClick={() => setActiveFenceStyle(st)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 border transition-all ${
                                        activeFenceStyle === st
                                            ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                    }`}
                                >
                                    <span className="w-3 h-1.5 rounded-full" style={{ backgroundColor: FENCE_STYLES[st].color }} />
                                    {FENCE_STYLES[st].name}
                                </button>
                            ))}
                            <span className="text-[11px] text-slate-400 italic ml-2">
                                Tip: Click & drag on the grid to draw a fence run (hold Shift for straight 90°).
                            </span>
                        </div>
                    )}

                    {!selectedElement && activeTool === 'box' && (
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-[10px] font-black uppercase text-slate-400">Structure / Object:</span>
                            {(Object.keys(BOX_PRESETS) as BoxPreset[]).map(pr => (
                                <button
                                    key={pr}
                                    type="button"
                                    onClick={() => setActiveBoxPreset(pr)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 border transition-all ${
                                        activeBoxPreset === pr
                                            ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                    }`}
                                >
                                    <span
                                        className="w-3 h-3 rounded-sm border"
                                        style={{ backgroundColor: BOX_PRESETS[pr].fill, borderColor: BOX_PRESETS[pr].stroke }}
                                    />
                                    {BOX_PRESETS[pr].label}
                                </button>
                            ))}
                            <span className="text-[11px] text-slate-400 italic ml-2">
                                Click to stamp or drag to draw custom size.
                            </span>
                        </div>
                    )}

                    {!selectedElement && (activeTool === 'gate_single' || activeTool === 'gate_double') && (
                        <div className="text-xs text-emerald-700 font-bold flex items-center gap-2">
                            <Plus className="w-4 h-4" />
                            Click anywhere on a fence line or canvas to place a {activeTool === 'gate_double' ? 'Double Gate (10ft default)' : 'Single Gate (4ft default)'}. You can rotate and edit width right after placing.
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
                                    className={`w-6 h-6 rounded-full border-2 transition-transform ${activeTextColor === c.value ? 'scale-110 border-emerald-500 ring-2 ring-emerald-200' : 'border-slate-200'}`}
                                    style={{ backgroundColor: c.value }}
                                    title={c.name}
                                />
                            ))}
                            <span className="text-[11px] text-slate-400 italic ml-2">
                                {activeTool === 'text' ? 'Click anywhere on the canvas to place a label or measurement value.' : 'Click & drag to sketch freely.'}
                            </span>
                        </div>
                    )}

                    {!selectedElement && activeTool === 'select' && (
                        <div className="text-xs text-slate-500 font-medium">
                            Click any fence, box, gate, or text on the canvas to move, resize, edit footage/values, rotate, or delete.
                        </div>
                    )}

                    {/* SELECTED ELEMENT INSPECTOR */}
                    {selectedElement && (
                        <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                            <div className="flex flex-wrap items-center gap-3 text-xs">
                                <span className="bg-emerald-100 text-emerald-800 font-black uppercase text-[10px] px-2.5 py-1 rounded-lg">
                                    Selected: {selectedElement.kind}
                                </span>

                                {selectedElement.kind === 'fence' && (
                                    <>
                                        <div className="flex items-center gap-1.5">
                                            <label className="text-[11px] font-bold text-slate-500">Length (LF):</label>
                                            <input
                                                ref={lengthInputRef}
                                                type="number"
                                                min="0"
                                                step="0.5"
                                                value={selectedElement.lengthFt}
                                                onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, lengthFt: e.target.value } : el, true)}
                                                className="w-20 bg-emerald-50 border-2 border-emerald-400 rounded-lg px-2 py-1 text-xs font-black text-slate-800 outline-none"
                                                placeholder="e.g. 45"
                                            />
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <label className="text-[11px] font-bold text-slate-500">Material:</label>
                                            <select
                                                value={selectedElement.style}
                                                onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, style: e.target.value as FenceStyle } : el, true)}
                                                className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-700 outline-none"
                                            >
                                                {(Object.keys(FENCE_STYLES) as FenceStyle[]).map(st => (
                                                    <option key={st} value={st}>{FENCE_STYLES[st].name}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <label className="text-[11px] font-bold text-slate-500">Note:</label>
                                            <input
                                                type="text"
                                                value={selectedElement.label || ''}
                                                onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'fence' ? { ...el, label: e.target.value } : el, true)}
                                                className="w-32 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-700 outline-none"
                                                placeholder="e.g. 6ft Privacy"
                                            />
                                        </div>
                                    </>
                                )}

                                {selectedElement.kind === 'box' && (
                                    <>
                                        <div className="flex items-center gap-1.5">
                                            <label className="text-[11px] font-bold text-slate-500">Label:</label>
                                            <input
                                                type="text"
                                                value={selectedElement.label}
                                                onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'box' ? { ...el, label: e.target.value } : el, true)}
                                                className="w-36 bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold text-slate-800 outline-none"
                                            />
                                        </div>
                                        <div className="flex items-center gap-1">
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
                                                    className={`px-2 py-1 rounded text-[10px] font-bold border ${selectedElement.preset === pr ? 'bg-slate-900 text-white border-slate-900' : 'bg-slate-50 text-slate-600 border-slate-200'}`}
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
                                            <label className="text-[11px] font-bold text-slate-500">Width (ft):</label>
                                            <input
                                                type="text"
                                                value={selectedElement.widthFt}
                                                onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'gate' ? { ...el, widthFt: e.target.value } : el, true)}
                                                className="w-16 bg-emerald-50 border-2 border-emerald-400 rounded-lg px-2 py-1 text-xs font-black text-slate-800 outline-none"
                                            />
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => updateElement(selectedElement.id, el => el.kind === 'gate' ? { ...el, rotation: (el.rotation + 45) % 360 } : el, true)}
                                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-bold flex items-center gap-1 border border-slate-200"
                                        >
                                            <RotateCw className="w-3.5 h-3.5" /> Rotate 45° ({selectedElement.rotation}°)
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => updateElement(selectedElement.id, el => el.kind === 'gate' ? { ...el, rotation: (el.rotation + 90) % 360 } : el, true)}
                                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-bold border border-slate-200"
                                        >
                                            +90°
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => updateElement(selectedElement.id, el => el.kind === 'gate' ? { ...el, flip: !el.flip } : el, true)}
                                            className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-bold flex items-center gap-1 border border-slate-200"
                                        >
                                            <FlipHorizontal className="w-3.5 h-3.5" /> Flip Swing
                                        </button>
                                    </>
                                )}

                                {selectedElement.kind === 'text' && (
                                    <>
                                        <div className="flex items-center gap-1.5">
                                            <label className="text-[11px] font-bold text-slate-500">Text / Value:</label>
                                            <input
                                                ref={textInputRef}
                                                type="text"
                                                value={selectedElement.text}
                                                onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'text' ? { ...el, text: e.target.value } : el, true)}
                                                className="w-48 bg-emerald-50 border-2 border-emerald-400 rounded-lg px-2.5 py-1 text-xs font-black text-slate-800 outline-none"
                                                placeholder="e.g. 45 LF / $3,500 / Tree"
                                            />
                                        </div>
                                        <div className="flex items-center gap-1">
                                            {TEXT_COLORS.map(c => (
                                                <button
                                                    key={c.value}
                                                    type="button"
                                                    onClick={() => updateElement(selectedElement.id, el => el.kind === 'text' ? { ...el, color: c.value } : el, true)}
                                                    className={`w-5 h-5 rounded-full border-2 ${selectedElement.color === c.value ? 'border-emerald-500 scale-110' : 'border-slate-200'}`}
                                                    style={{ backgroundColor: c.value }}
                                                />
                                            ))}
                                        </div>
                                        <select
                                            value={selectedElement.fontSize}
                                            onChange={(e) => updateElement(selectedElement.id, el => el.kind === 'text' ? { ...el, fontSize: Number(e.target.value) } : el, true)}
                                            className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 text-xs font-bold text-slate-700"
                                        >
                                            <option value={12}>Small</option>
                                            <option value={15}>Medium</option>
                                            <option value={20}>Large</option>
                                            <option value={26}>XL</option>
                                        </select>
                                        <button
                                            type="button"
                                            onClick={() => updateElement(selectedElement.id, el => el.kind === 'text' ? { ...el, hasBadge: !el.hasBadge } : el, true)}
                                            className={`px-2 py-1 rounded-lg text-[11px] font-bold border ${selectedElement.hasBadge ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-200'}`}
                                        >
                                            Box Frame
                                        </button>
                                    </>
                                )}
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setSelectedId(null)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold flex items-center gap-1"
                                >
                                    <Check className="w-3.5 h-3.5" /> Done
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        pushHistory(elements.filter(e => e.id !== selectedElement.id));
                                        setSelectedId(null);
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-bold flex items-center gap-1"
                                >
                                    <Trash2 className="w-3.5 h-3.5" /> Delete
                                </button>
                            </div>
                        </div>
                    )}
                </div>

                {/* ── INTERACTIVE BLUEPRINT CANVAS ── */}
                <div className="flex-1 bg-slate-200/70 p-3 md:p-4 overflow-hidden flex items-center justify-center">
                    <div className="w-full h-full bg-white rounded-2xl shadow-inner border-2 border-slate-300 overflow-hidden flex items-center justify-center relative">
                        <svg
                            ref={svgRef}
                            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
                            className="w-full h-full select-none touch-none"
                            style={{
                                cursor: activeTool === 'select' ? 'default' : 'crosshair',
                                maxHeight: '100%',
                                maxWidth: '100%'
                            }}
                            onPointerDown={handleCanvasPointerDown}
                            onPointerMove={handleCanvasPointerMove}
                            onPointerUp={handleCanvasPointerUp}
                        >
                            <defs>
                                <pattern id="minorGrid" width={GRID_SIZE} height={GRID_SIZE} patternUnits="userSpaceOnUse">
                                    <path d={`M ${GRID_SIZE} 0 L 0 0 0 ${GRID_SIZE}`} fill="none" stroke="#e2e8f0" strokeWidth="0.7" />
                                </pattern>
                                <pattern id="majorGrid" width={GRID_SIZE * 5} height={GRID_SIZE * 5} patternUnits="userSpaceOnUse">
                                    <rect width={GRID_SIZE * 5} height={GRID_SIZE * 5} fill="url(#minorGrid)" />
                                    <path d={`M ${GRID_SIZE * 5} 0 L 0 0 0 ${GRID_SIZE * 5}`} fill="none" stroke="#cbd5e1" strokeWidth="1.2" />
                                </pattern>
                            </defs>

                            {/* Background */}
                            <rect
                                data-canvas-bg="true"
                                width={CANVAS_W}
                                height={CANVAS_H}
                                fill={showGrid ? 'url(#majorGrid)' : '#ffffff'}
                            />

                            {/* Subtle Architectural Border & Compass Rose */}
                            <rect
                                data-canvas-bg="true"
                                x={8}
                                y={8}
                                width={CANVAS_W - 16}
                                height={CANVAS_H - 16}
                                fill="none"
                                stroke="#94a3b8"
                                strokeWidth={1.2}
                                rx={4}
                                pointerEvents="none"
                            />

                            {/* Compass Rose (Top Right) */}
                            <g transform={`translate(${CANVAS_W - 44}, 42)`} pointerEvents="none" opacity={0.75}>
                                <circle cx={0} cy={0} r={18} fill="#ffffff" fillOpacity={0.85} stroke="#94a3b8" strokeWidth={1.2} />
                                <polygon points="0,-13 4,2 0,-1 -4,2" fill="#0f172a" />
                                <polygon points="0,13 4,-2 0,1 -4,-2" fill="#cbd5e1" />
                                <text x={0} y={-20} textAnchor="middle" fontSize={9.5} fontWeight="900" fill="#0f172a" fontFamily="system-ui, sans-serif">N</text>
                            </g>

                            {/* Scale Legend (Bottom Left) */}
                            <g transform={`translate(22, ${CANVAS_H - 22})`} pointerEvents="none" opacity={0.8}>
                                <rect x={0} y={-14} width={220} height={20} rx={4} fill="#ffffff" fillOpacity={0.9} stroke="#e2e8f0" />
                                <text x={8} y={-1} fontSize={9.5} fontWeight="700" fill="#475569" fontFamily="system-ui, sans-serif">
                                    COASTAL VA FENCING • 1 Grid Box ≈ 5 FT
                                </text>
                            </g>

                            {/* Material Legend (Bottom Right) */}
                            <g transform={`translate(${CANVAS_W - 355}, ${CANVAS_H - 22})`} pointerEvents="none" opacity={0.9}>
                                <rect x={0} y={-14} width={335} height={20} rx={4} fill="#ffffff" fillOpacity={0.92} stroke="#e2e8f0" />
                                {(Object.keys(FENCE_STYLES) as FenceStyle[]).map((st, idx) => (
                                    <g key={st} transform={`translate(${10 + idx * 65}, -4)`}>
                                        <line
                                            x1={0} y1={0} x2={14} y2={0}
                                            stroke={FENCE_STYLES[st].color}
                                            strokeWidth={3}
                                            strokeDasharray={FENCE_STYLES[st].dash}
                                        />
                                        <text x={18} y={3} fontSize={8.5} fontWeight="700" fill="#334155" fontFamily="system-ui, sans-serif">
                                            {FENCE_STYLES[st].short}
                                        </text>
                                    </g>
                                ))}
                            </g>

                            {/* Render Placed Elements */}
                            {orderedElements.map(el => {
                                if (el.kind === 'fence') return renderFenceElement(el);
                                if (el.kind === 'box') return renderBoxElement(el);
                                if (el.kind === 'gate') return renderGateElement(el);
                                if (el.kind === 'text') return renderTextElement(el);
                                if (el.kind === 'freehand') return renderFreehandElement(el);
                                return null;
                            })}

                            {/* Render Draft Element While Drawing */}
                            {draftElement && (
                                <>
                                    {draftElement.kind === 'fence' && renderFenceElement(draftElement, true)}
                                    {draftElement.kind === 'box' && renderBoxElement(draftElement, true)}
                                    {draftElement.kind === 'freehand' && renderFreehandElement(draftElement, true)}
                                </>
                            )}
                        </svg>
                    </div>
                </div>

                {/* ── FOOTER NOTES BAR ── */}
                <div className="bg-slate-50 border-t border-slate-200 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 flex-1 min-w-[260px]">
                        <Compass className="w-4 h-4 text-emerald-600 shrink-0" />
                        <input
                            type="text"
                            value={sketchNotes}
                            onChange={(e) => setSketchNotes(e.target.value)}
                            placeholder="Add site sketch notes (e.g. slope on left side, dog-ear 6ft pine, neighbor tie-in)..."
                            className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-emerald-400"
                        />
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold transition-all"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={handleSaveSketch}
                            className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-md transition-all"
                        >
                            <Save className="w-4 h-4" /> Save Sketch to Lead
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default FenceSketchModal;
