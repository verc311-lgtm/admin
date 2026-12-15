import { supabase } from '../src/supabaseClient';
import { PricingItem, getDefaultCatalog } from './pricingCalculator';

export type FenceHeight = '4ft' | '6ft' | '8ft';
export type FenceMaterialKey = 'wood' | 'vinyl' | 'chainlink' | 'aluminum' | 'custom';

export interface FenceRates {
    demo: number;
    chainlink_4ft: number;
    chainlink_6ft: number;
    chainlink_8ft: number;
    wood_4ft: number;
    wood_6ft: number;
    wood_8ft: number;
    vinyl_4ft: number;
    vinyl_6ft: number;
    vinyl_8ft: number;
    aluminum_4ft: number;
    aluminum_6ft: number;
    aluminum_8ft: number;
    custom_4ft: number;
    custom_6ft: number;
    custom_8ft: number;
    gate_single: number;
    gate_double: number;
}

export const DEFAULT_FENCE_RATES: FenceRates = {
    demo: 6.00,
    chainlink_4ft: 25.00,
    chainlink_6ft: 35.00,
    chainlink_8ft: 40.00,
    wood_4ft: 30.00,
    wood_6ft: 37.00,
    wood_8ft: 45.00,
    vinyl_4ft: 37.00,
    vinyl_6ft: 45.00,
    vinyl_8ft: 55.00,
    aluminum_4ft: 33.00,
    aluminum_6ft: 42.00,
    aluminum_8ft: 52.00,
    custom_4ft: 0,
    custom_6ft: 0,
    custom_8ft: 0,
    gate_single: 470.00,
    gate_double: 850.00,
};

interface RateCatalogSpec {
    rateKey: keyof FenceRates;
    defaultId: string;
    defaultLabel: string;
    unit: 'lf' | 'fixed';
    match: (label: string, id: string) => boolean;
}

const RATE_CATALOG_SPECS: RateCatalogSpec[] = [
    {
        rateKey: 'demo',
        defaultId: 'demolition_fence',
        defaultLabel: 'Demolition Fence',
        unit: 'lf',
        match: (lbl, id) => id === 'demolition_fence' || /demolition|demo/i.test(lbl)
    },
    {
        rateKey: 'chainlink_4ft',
        defaultId: 'chain_link_4ft',
        defaultLabel: 'Chain Link 4ft',
        unit: 'lf',
        match: (lbl, id) => id === 'chain_link_4ft' || /chain\s*link.*4\s*ft/i.test(lbl)
    },
    {
        rateKey: 'chainlink_6ft',
        defaultId: 'chain_link_6ft',
        defaultLabel: 'Chain Link Fence 6ft',
        unit: 'lf',
        match: (lbl, id) => id === 'chain_link_6ft' || /chain\s*link.*6\s*ft/i.test(lbl)
    },
    {
        rateKey: 'chainlink_8ft',
        defaultId: 'chain_link_8ft',
        defaultLabel: 'Chain Link Fence 8ft',
        unit: 'lf',
        match: (lbl, id) => id === 'chain_link_8ft' || /chain\s*link.*8\s*ft/i.test(lbl)
    },
    {
        rateKey: 'wood_4ft',
        defaultId: 'wood_fence_4ft',
        defaultLabel: 'Wood Fence 4ft',
        unit: 'lf',
        match: (lbl, id) => id === 'wood_fence_4ft' || /wood.*4\s*ft/i.test(lbl)
    },
    {
        rateKey: 'wood_6ft',
        defaultId: 'wood_fence_6ft',
        defaultLabel: 'Wood Fence 6ft',
        unit: 'lf',
        match: (lbl, id) => id === 'wood_fence_6ft' || /wood.*6\s*ft/i.test(lbl)
    },
    {
        rateKey: 'wood_8ft',
        defaultId: 'wood_fence_8ft',
        defaultLabel: 'Wood Fence 8ft',
        unit: 'lf',
        match: (lbl, id) => id === 'wood_fence_8ft' || /wood.*8\s*ft/i.test(lbl)
    },
    {
        rateKey: 'vinyl_4ft',
        defaultId: 'vinyl_fence_4ft',
        defaultLabel: 'Vinyl Fence 4ft',
        unit: 'lf',
        match: (lbl, id) => id === 'vinyl_fence_4ft' || /vinyl.*4\s*ft/i.test(lbl)
    },
    {
        rateKey: 'vinyl_6ft',
        defaultId: 'vinyl_fence_6ft',
        defaultLabel: 'Vinyl Fence 6ft',
        unit: 'lf',
        match: (lbl, id) => id === 'vinyl_fence_6ft' || /vinyl.*6\s*ft/i.test(lbl)
    },
    {
        rateKey: 'vinyl_8ft',
        defaultId: 'vinyl_fence_8ft',
        defaultLabel: 'Vinyl Fence 8ft',
        unit: 'lf',
        match: (lbl, id) => id === 'vinyl_fence_8ft' || /vinyl.*8\s*ft/i.test(lbl)
    },
    {
        rateKey: 'aluminum_4ft',
        defaultId: 'aluminum_fence_4ft',
        defaultLabel: 'Aluminum Fence 4ft',
        unit: 'lf',
        match: (lbl, id) => id === 'aluminum_fence_4ft' || /aluminum.*4\s*ft/i.test(lbl)
    },
    {
        rateKey: 'aluminum_6ft',
        defaultId: 'aluminum_fence_6ft',
        defaultLabel: 'Aluminum Fence 6ft',
        unit: 'lf',
        match: (lbl, id) => id === 'aluminum_fence_6ft' || /aluminum.*6\s*ft/i.test(lbl)
    },
    {
        rateKey: 'aluminum_8ft',
        defaultId: 'aluminum_fence_8ft',
        defaultLabel: 'Aluminum Fence 8ft',
        unit: 'lf',
        match: (lbl, id) => id === 'aluminum_fence_8ft' || /aluminum.*8\s*ft/i.test(lbl)
    },
    {
        rateKey: 'custom_4ft',
        defaultId: 'custom_fence_4ft',
        defaultLabel: 'Custom Fence 4ft',
        unit: 'lf',
        match: (lbl, id) => id === 'custom_fence_4ft' || /custom\s*fence.*4\s*ft/i.test(lbl)
    },
    {
        rateKey: 'custom_6ft',
        defaultId: 'custom_fence_6ft',
        defaultLabel: 'Custom Fence 6ft',
        unit: 'lf',
        match: (lbl, id) => id === 'custom_fence_6ft' || /custom\s*fence.*6\s*ft/i.test(lbl)
    },
    {
        rateKey: 'custom_8ft',
        defaultId: 'custom_fence_8ft',
        defaultLabel: 'Custom Fence 8ft',
        unit: 'lf',
        match: (lbl, id) => id === 'custom_fence_8ft' || /custom\s*fence.*8\s*ft/i.test(lbl)
    },
    {
        rateKey: 'gate_single',
        defaultId: 'gate_single',
        defaultLabel: 'Gate Single',
        unit: 'fixed',
        match: (lbl, id) => id === 'gate_single' || /gate\s*single|single\s*gate/i.test(lbl)
    },
    {
        rateKey: 'gate_double',
        defaultId: 'gate_double',
        defaultLabel: 'Gate Double',
        unit: 'fixed',
        match: (lbl, id) => id === 'gate_double' || /gate\s*double|double\s*gate/i.test(lbl)
    }
];

export const getRateForMaterialHeight = (
    rates: FenceRates,
    material: FenceMaterialKey,
    height: FenceHeight
): number => {
    const key = `${material}_${height}` as keyof FenceRates;
    const val = Number(rates[key]);
    return !isNaN(val) && val >= 0 ? val : DEFAULT_FENCE_RATES[key];
};

export const extractFenceRatesFromCatalog = (
    catalog: Record<string, PricingItem[]> | null | undefined
): FenceRates => {
    const rates: FenceRates = { ...DEFAULT_FENCE_RATES };
    const fenceItems = catalog && Array.isArray(catalog['Fence']) ? catalog['Fence'] : [];
    if (fenceItems.length === 0) return rates;

    for (const spec of RATE_CATALOG_SPECS) {
        const found = fenceItems.find(
            item => item && spec.match(String(item.label || ''), String(item.id || ''))
        );
        if (found && !isNaN(Number(found.price))) {
            rates[spec.rateKey] = Number(found.price);
        }
    }
    return rates;
};

export const mergeFenceRatesIntoCatalog = (
    existingCatalog: Record<string, PricingItem[]> | null | undefined,
    rates: FenceRates
): Record<string, PricingItem[]> => {
    const base: Record<string, PricingItem[]> =
        existingCatalog && typeof existingCatalog === 'object' && Object.keys(existingCatalog).length > 0
            ? JSON.parse(JSON.stringify(existingCatalog))
            : getDefaultCatalog();

    const fenceList: PricingItem[] = Array.isArray(base['Fence']) ? [...base['Fence']] : [];

    for (const spec of RATE_CATALOG_SPECS) {
        const priceVal = Math.max(0, Number(rates[spec.rateKey]) || 0);
        const idx = fenceList.findIndex(
            item => item && spec.match(String(item.label || ''), String(item.id || ''))
        );
        if (idx >= 0) {
            fenceList[idx] = { ...fenceList[idx], price: priceVal };
        } else {
            fenceList.push({
                id: spec.defaultId,
                label: spec.defaultLabel,
                price: priceVal,
                category: 'material',
                isDefault: false,
                unit: spec.unit
            });
        }
    }

    base['Fence'] = fenceList;
    return base;
};

const readLocalCatalog = (): Record<string, PricingItem[]> | null => {
    try {
        const raw = localStorage.getItem('cva_pricing_catalog');
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return parsed;
        }
    } catch {
        // ignore localStorage parse errors
    }
    return null;
};

export const loadLiveFenceRates = async (): Promise<FenceRates> => {
    // 1. Try live Supabase AI Estimator catalog first so both tools are 100% connected
    try {
        const { data, error } = await supabase
            .from('cva_settings')
            .select('value')
            .eq('key', 'ai_estimator_pricing_catalog')
            .maybeSingle();

        if (!error && data?.value) {
            const parsed = JSON.parse(data.value);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                try {
                    localStorage.setItem('cva_pricing_catalog', JSON.stringify(parsed));
                } catch {}
                return extractFenceRatesFromCatalog(parsed);
            }
        }
    } catch (err) {
        console.warn('Could not load live fence pricing from Supabase, using local cache:', err);
    }

    // 2. Fallback to localStorage AI Estimator catalog
    const localCat = readLocalCatalog();
    if (localCat) {
        return extractFenceRatesFromCatalog(localCat);
    }

    return { ...DEFAULT_FENCE_RATES };
};

export const saveLiveFenceRates = async (
    rates: FenceRates
): Promise<{ success: boolean; error?: string }> => {
    let baseCatalog: Record<string, PricingItem[]> | null = readLocalCatalog();

    // Fetch latest cloud catalog first so we never clobber Marine Construction or other updates
    try {
        const { data } = await supabase
            .from('cva_settings')
            .select('value')
            .eq('key', 'ai_estimator_pricing_catalog')
            .maybeSingle();

        if (data?.value) {
            const parsed = JSON.parse(data.value);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                baseCatalog = parsed;
            }
        }
    } catch {
        // fallback to local
    }

    const merged = mergeFenceRatesIntoCatalog(baseCatalog, rates);

    // Always update local cache immediately
    try {
        localStorage.setItem('cva_pricing_catalog', JSON.stringify(merged));
    } catch {}

    // Persist to Supabase so AI Estimator & all devices see the updated prices immediately
    try {
        const { error } = await supabase
            .from('cva_settings')
            .upsert({
                key: 'ai_estimator_pricing_catalog',
                value: JSON.stringify(merged)
            });

        if (error) {
            return { success: false, error: error.message };
        }
        return { success: true };
    } catch (err: any) {
        return { success: false, error: err?.message || 'Database save failed' };
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// GEOMETRIC MATERIAL TAKEOFF & COST ESTIMATION ENGINE
// ─────────────────────────────────────────────────────────────────────────────

export interface TakeoffFenceInput {
    kind: string;
    x1?: number;
    y1?: number;
    x2?: number;
    y2?: number;
    label?: string;
    style?: string;
    workMode?: 'new' | 'demo' | 'demo_and_build';
    heightFt?: FenceHeight;
    lengthFt?: string;
    gateType?: 'single' | 'double';
    widthFt?: string;
}

export interface CostLineItem {
    id: string;
    description: string;
    category: 'build' | 'demo' | 'gate';
    qty: number;
    unit: 'LF' | 'EA';
    unitPrice: number;
    subtotal: number;
}

export interface MaterialLineItem {
    item: string;
    specification: string;
    qty: number;
    unit: string;
    notes: string;
}

export interface MaterialGroupBreakdown {
    material: FenceMaterialKey;
    materialName: string;
    heightFt: FenceHeight;
    totalLF: number;
    baySpacingFt: number;
    panels: number;
    woodPickets: number;
    woodRails: number;
    woodRailsPerBay: number;
    woodScrewBoxes: number;
    chainLinkRolls: number;
    chainLinkTopRails: number;
}

export interface FenceTakeoffReport {
    totalBuildLF: number;
    totalDemoLF: number;
    demoOnlyLF: number;
    demoAndBuildLF: number;
    singleGates: number;
    doubleGates: number;
    heightsSummary: string;
    // Post Breakdown
    cornerPosts: number;
    endPosts: number;
    linePosts: number;
    gatePosts: number;
    totalPosts: number;
    concreteBags: number;
    // Material Totals
    totalPanels: number;
    totalWoodPickets: number;
    totalWoodRails: number;
    groups: MaterialGroupBreakdown[];
    materialList: MaterialLineItem[];
    costLines: CostLineItem[];
    grandTotal: number;
}

const MATERIAL_LABELS: Record<FenceMaterialKey, string> = {
    wood: 'Wood Privacy Fence',
    vinyl: 'Vinyl Privacy Fence',
    chainlink: 'Chain Link Fence',
    aluminum: 'Aluminum Fence',
    custom: 'Custom Fence'
};

const BAY_WIDTH_FT: Record<FenceMaterialKey, number> = {
    wood: 8,
    vinyl: 8,
    aluminum: 6,
    chainlink: 10,
    custom: 8
};

export const calculateFenceTakeoff = (
    elements: TakeoffFenceInput[],
    rates: FenceRates
): FenceTakeoffReport => {
    const round1 = (n: number) => Math.round(n * 10) / 10;
    const round2 = (n: number) => Math.round(n * 100) / 100;

    let newBuildLF = 0;
    let demoOnlyLF = 0;
    let demoAndBuildLF = 0;
    let singleGates = 0;
    let doubleGates = 0;

    interface BuildSegment {
        x1: number;
        y1: number;
        x2: number;
        y2: number;
        material: FenceMaterialKey;
        heightFt: FenceHeight;
        lf: number;
    }

    const buildSegments: BuildSegment[] = [];
    const groupMap = new Map<string, { material: FenceMaterialKey; heightFt: FenceHeight; lf: number }>();

    for (const el of elements) {
        if (el.kind === 'gate') {
            if (el.gateType === 'double') doubleGates++;
            else singleGates++;
            continue;
        }
        if (el.kind !== 'fence') continue;

        const lf = parseFloat(String(el.lengthFt || '0'));
        if (isNaN(lf) || lf <= 0) continue;

        const mode = el.workMode || (el.style === 'demo' ? 'demo' : 'new');
        if (mode === 'demo') {
            demoOnlyLF += lf;
            continue;
        }
        if (mode === 'demo_and_build') {
            demoAndBuildLF += lf;
        } else {
            newBuildLF += lf;
        }

        const mat: FenceMaterialKey =
            el.style === 'vinyl' || el.style === 'chainlink' || el.style === 'aluminum' || el.style === 'wood' || el.style === 'custom'
                ? el.style
                : 'wood';
        const h: FenceHeight = el.heightFt === '4ft' || el.heightFt === '8ft' ? el.heightFt : '6ft';

        buildSegments.push({
            x1: el.x1 || 0,
            y1: el.y1 || 0,
            x2: el.x2 || 0,
            y2: el.y2 || 0,
            material: mat,
            heightFt: h,
            lf
        });

        const key = `${mat}__${h}`;
        const prev = groupMap.get(key);
        if (prev) {
            prev.lf = round1(prev.lf + lf);
        } else {
            groupMap.set(key, { material: mat, heightFt: h, lf: round1(lf) });
        }
    }

    // 1. Vertex-Cluster Topology for Accurate Corner, End, and Line Posts
    interface VertexNode {
        x: number;
        y: number;
        dirs: { ux: number; uy: number }[];
    }
    const VERTEX_SNAP_PX = 18;
    const vertices: VertexNode[] = [];

    const addVertexEndpoint = (x: number, y: number, dx: number, dy: number) => {
        const len = Math.hypot(dx, dy) || 1;
        const dir = { ux: dx / len, uy: dy / len };
        const existing = vertices.find(v => Math.hypot(v.x - x, v.y - y) <= VERTEX_SNAP_PX);
        if (existing) {
            existing.dirs.push(dir);
        } else {
            vertices.push({ x, y, dirs: [dir] });
        }
    };

    let interiorLinePosts = 0;
    for (const seg of buildSegments) {
        addVertexEndpoint(seg.x1, seg.y1, seg.x2 - seg.x1, seg.y2 - seg.y1);
        addVertexEndpoint(seg.x2, seg.y2, seg.x1 - seg.x2, seg.y1 - seg.y2);

        const bayW = BAY_WIDTH_FT[seg.material];
        const segBays = Math.max(1, Math.ceil(seg.lf / bayW));
        interiorLinePosts += Math.max(0, segBays - 1);
    }

    let endPosts = 0;
    let cornerPosts = 0;
    let straightJunctionPosts = 0;

    for (const v of vertices) {
        if (v.dirs.length === 1) {
            endPosts++;
        } else if (v.dirs.length === 2) {
            const dot = v.dirs[0].ux * v.dirs[1].ux + v.dirs[0].uy * v.dirs[1].uy;
            // Straight continuation has opposing outgoing vectors (dot ~ -1.0)
            if (dot < -0.92) {
                straightJunctionPosts++;
            } else {
                cornerPosts++;
            }
        } else if (v.dirs.length >= 3) {
            cornerPosts++;
        }
    }

    const linePosts = interiorLinePosts + straightJunctionPosts;
    const gatePosts = (singleGates + doubleGates) * 2;
    const structuralPosts = cornerPosts + endPosts + linePosts;
    const totalPosts = structuralPosts + gatePosts;

    // Concrete: 2 bags (50/60lb) per standard post + 3 bags per heavy-duty gate post
    const concreteBags = structuralPosts * 2 + gatePosts * 3;

    // 2. Material Group Breakdown & Detailed Material List
    const groups: MaterialGroupBreakdown[] = [];
    const materialList: MaterialLineItem[] = [];
    const costLines: CostLineItem[] = [];

    let totalPanels = 0;
    let totalWoodPickets = 0;
    let totalWoodRails = 0;

    const sortedGroups = Array.from(groupMap.values()).sort((a, b) => b.lf - a.lf);
    const heightsPresent = Array.from(new Set(sortedGroups.map(g => g.heightFt)));
    const heightsSummary = heightsPresent.length > 0 ? heightsPresent.join(', ') : '6ft';

    for (const g of sortedGroups) {
        const bayW = BAY_WIDTH_FT[g.material];
        const panels = Math.ceil(g.lf / bayW);
        totalPanels += panels;

        let woodPickets = 0;
        let woodRails = 0;
        let woodRailsPerBay = 0;
        let woodScrewBoxes = 0;
        let chainLinkRolls = 0;
        let chainLinkTopRails = 0;

        if (g.material === 'wood') {
            // Standard 5.5" dog-ear picket -> 18 pickets per 8ft bay (2.25 pickets/LF)
            woodPickets = Math.ceil(g.lf * 2.25);
            woodRailsPerBay = g.heightFt === '8ft' ? 4 : g.heightFt === '6ft' ? 3 : 2;
            woodRails = panels * woodRailsPerBay;
            woodScrewBoxes = Math.max(1, Math.ceil((woodPickets * woodRailsPerBay * 2) / 500));
            totalWoodPickets += woodPickets;
            totalWoodRails += woodRails;
        } else if (g.material === 'chainlink') {
            chainLinkRolls = Math.ceil(g.lf / 50);
            chainLinkTopRails = Math.ceil(g.lf / 21);
        }

        groups.push({
            material: g.material,
            materialName: MATERIAL_LABELS[g.material],
            heightFt: g.heightFt,
            totalLF: g.lf,
            baySpacingFt: bayW,
            panels,
            woodPickets,
            woodRails,
            woodRailsPerBay,
            woodScrewBoxes,
            chainLinkRolls,
            chainLinkTopRails
        });

        // Cost Estimate Line for this Material + Height
        const unitPrice = getRateForMaterialHeight(rates, g.material, g.heightFt);
        const subtotal = round2(g.lf * unitPrice);
        costLines.push({
            id: `${g.material}_${g.heightFt}`,
            description: `${MATERIAL_LABELS[g.material]} (${g.heightFt} Height)`,
            category: 'build',
            qty: g.lf,
            unit: 'LF',
            unitPrice,
            subtotal
        });
    }

    // Build Broken-Down Material List (Crew Takeoff)
    const primaryPostLength = heightsPresent.includes('8ft')
        ? "10' Length (for 8ft Fence)"
        : heightsPresent.includes('6ft')
            ? "8' Length (for 6ft Fence)"
            : "6' Length (for 4ft Fence)";

    if (totalPosts > 0) {
        if (cornerPosts > 0) {
            materialList.push({
                item: 'Corner Posts',
                specification: `Heavy-Duty Corner / Junction Post — ${primaryPostLength}`,
                qty: cornerPosts,
                unit: 'pcs',
                notes: '90° / 45° corners & T-intersections'
            });
        }
        if (endPosts > 0) {
            materialList.push({
                item: 'End / Terminal Posts',
                specification: `Terminal End Post — ${primaryPostLength}`,
                qty: endPosts,
                unit: 'pcs',
                notes: 'Fence run start/stop & house tie-ins'
            });
        }
        if (linePosts > 0) {
            materialList.push({
                item: 'Line Posts',
                specification: `Standard Line Post — ${primaryPostLength}`,
                qty: linePosts,
                unit: 'pcs',
                notes: 'Spaced along straight runs'
            });
        }
        if (gatePosts > 0) {
            materialList.push({
                item: 'Gate Posts (Reinforced)',
                specification: `Heavy-Duty Hinge & Latch Posts — ${primaryPostLength}`,
                qty: gatePosts,
                unit: 'pcs',
                notes: `${singleGates + doubleGates} gate(s) × 2 posts`
            });
        }
        materialList.push({
            item: 'Concrete Mix (Fast-Setting)',
            specification: '50–60 lb Concrete Bags',
            qty: concreteBags,
            unit: 'bags',
            notes: `2 bags/post (${structuralPosts}) + 3 bags/gate post (${gatePosts})`
        });
    }

    // Add Material-Specific Panels, Pickets, Rails, Rolls
    for (const grp of groups) {
        if (grp.material === 'wood') {
            materialList.push({
                item: `Wood Fence Sections / Panels (${grp.heightFt})`,
                specification: `8' Wide Bays (${grp.totalLF} LF total)`,
                qty: grp.panels,
                unit: 'panels',
                notes: 'Stick-built or pre-assembled 8ft sections'
            });
            materialList.push({
                item: `Wood Pickets — 1"×6"×${grp.heightFt}`,
                specification: `Pressure-Treated Dog-Ear Pickets (${grp.heightFt} Height)`,
                qty: grp.woodPickets,
                unit: 'pickets',
                notes: `~18 pickets per 8ft section (2.25/LF)`
            });
            materialList.push({
                item: `Horizontal Stringers / Rails (2"×4"×8')`,
                specification: `Pressure-Treated Rails (${grp.woodRailsPerBay} rails/section)`,
                qty: grp.woodRails,
                unit: 'pcs',
                notes: `${grp.panels} sections × ${grp.woodRailsPerBay} rails`
            });
            materialList.push({
                item: 'Exterior Fence Screws / Ring-Shank Nails',
                specification: 'Coated Exterior Fasteners (500 ct / 5 lb Box)',
                qty: grp.woodScrewBoxes,
                unit: 'boxes',
                notes: 'For picket & rail attachment'
            });
        } else if (grp.material === 'vinyl') {
            materialList.push({
                item: `Vinyl Privacy Panels (${grp.heightFt})`,
                specification: `8' Wide × ${grp.heightFt} High Vinyl Panel Kits (${grp.totalLF} LF)`,
                qty: grp.panels,
                unit: 'panels',
                notes: 'Includes top/bottom rails & pickets'
            });
            materialList.push({
                item: 'Vinyl Post Caps (5"×5")',
                specification: 'Matching Pyramid / Flat Vinyl Caps',
                qty: groups.length === 1 ? totalPosts : grp.panels + 1,
                unit: 'pcs',
                notes: '1 cap per vinyl post (incl. PVC glue)'
            });
        } else if (grp.material === 'chainlink') {
            materialList.push({
                item: `Chain Link Fabric Rolls (${grp.heightFt})`,
                specification: `50' Rolls × ${grp.heightFt} High Galvanized Mesh (${grp.totalLF} LF)`,
                qty: grp.chainLinkRolls,
                unit: 'rolls',
                notes: `${grp.panels} bays @ 10ft post spacing`
            });
            materialList.push({
                item: `Chain Link Top Rail (1-3/8" × 21')`,
                specification: 'Galvanized Swedged Top Rail Pipe',
                qty: grp.chainLinkTopRails,
                unit: 'sticks',
                notes: 'Plus loop caps, tension bars, bands & ties'
            });
        } else if (grp.material === 'aluminum') {
            materialList.push({
                item: `Aluminum Fence Panels (${grp.heightFt})`,
                specification: `6' Wide × ${grp.heightFt} High Powder-Coated Panels (${grp.totalLF} LF)`,
                qty: grp.panels,
                unit: 'panels',
                notes: '6ft bay spacing w/ brackets & screws'
            });
        } else if (grp.material === 'custom') {
            materialList.push({
                item: `Custom Fence Sections (${grp.heightFt})`,
                specification: `8' Bays × ${grp.heightFt} High Custom Specification (${grp.totalLF} LF)`,
                qty: grp.panels,
                unit: 'panels',
                notes: 'Custom fence style & hardware per project notes'
            });
        }
    }

    // Add Gates to Material List & Cost Lines
    if (singleGates > 0) {
        materialList.push({
            item: 'Single Walk Gate Kit(s)',
            specification: `Complete Gate Frame, Heavy-Duty Hinges & Latch (${heightsSummary})`,
            qty: singleGates,
            unit: 'kits',
            notes: 'Standard 3\'–5\' walk gate'
        });
        costLines.push({
            id: 'gate_single',
            description: `Single Gate(s) — Complete Installed`,
            category: 'gate',
            qty: singleGates,
            unit: 'EA',
            unitPrice: rates.gate_single,
            subtotal: round2(singleGates * rates.gate_single)
        });
    }

    if (doubleGates > 0) {
        materialList.push({
            item: 'Double Drive Gate Kit(s)',
            specification: `Dual-Leaf Gate Frame, Hinges, Latch & Drop Rod (${heightsSummary})`,
            qty: doubleGates,
            unit: 'kits',
            notes: 'Standard 8\'–12\' drive gate'
        });
        costLines.push({
            id: 'gate_double',
            description: `Double Gate(s) — Complete Installed`,
            category: 'gate',
            qty: doubleGates,
            unit: 'EA',
            unitPrice: rates.gate_double,
            subtotal: round2(doubleGates * rates.gate_double)
        });
    }

    // Add Demo to Cost Lines & Material/Disposal Notes
    const totalDemoLF = round1(demoOnlyLF + demoAndBuildLF);
    if (totalDemoLF > 0) {
        costLines.push({
            id: 'demo_fence',
            description: 'Demolition & Haul-Away of Existing Fence',
            category: 'demo',
            qty: totalDemoLF,
            unit: 'LF',
            unitPrice: rates.demo,
            subtotal: round2(totalDemoLF * rates.demo)
        });
    }

    const totalBuildLF = round1(newBuildLF + demoAndBuildLF);
    const grandTotal = round2(costLines.reduce((acc, item) => acc + item.subtotal, 0));

    return {
        totalBuildLF,
        totalDemoLF,
        demoOnlyLF: round1(demoOnlyLF),
        demoAndBuildLF: round1(demoAndBuildLF),
        singleGates,
        doubleGates,
        heightsSummary,
        cornerPosts,
        endPosts,
        linePosts,
        gatePosts,
        totalPosts,
        concreteBags,
        totalPanels,
        totalWoodPickets,
        totalWoodRails,
        groups,
        materialList,
        costLines,
        grandTotal
    };
};

// ─────────────────────────────────────────────────────────────────────────────
// CAD SKETCH -> FORMAL PROPOSAL CONVERTER (Matches AI Estimator Section Format)
// ─────────────────────────────────────────────────────────────────────────────

export interface CADProposalSectionDraft {
    id: string;
    type: string;
    dimensions: string;
    selectedItems: string[];
    description: string;
    price: number;
}

export interface CADProposalDraft {
    projectTitle: string;
    sections: CADProposalSectionDraft[];
    aiSpecialNotes: string;
    estimatedTotal: number;
    sketchPhotoUrl?: string;
}

const getCatalogItemIdForMaterialHeight = (material: FenceMaterialKey, heightFt: FenceHeight): string => {
    const prefixMap: Record<FenceMaterialKey, string> = {
        chainlink: 'chain_link',
        wood: 'wood_fence',
        vinyl: 'vinyl_fence',
        aluminum: 'aluminum_fence',
        custom: 'custom_fence'
    };
    return `${prefixMap[material]}_${heightFt}`;
};

export const buildProposalDraftFromFenceSketch = (
    elements: TakeoffFenceInput[],
    rates: FenceRates,
    sketchNotes?: string,
    sketchPhotoUrl?: string
): CADProposalDraft => {
    const takeoff = calculateFenceTakeoff(elements, rates);
    const sections: CADProposalSectionDraft[] = [];
    const baseTs = Date.now();
    let seq = 1;

    // Collect individual run lengths for crisp descriptions like "(72FT × 6FT) + (20FT × 6FT)"
    const demoRuns: string[] = [];
    const buildRunsByKey = new Map<string, string[]>();
    const singleGateWidths: string[] = [];
    const doubleGateWidths: string[] = [];

    for (const el of elements) {
        if (el.kind === 'gate') {
            const wStr = el.widthFt ? `${el.widthFt}FT` : (el.gateType === 'double' ? '10FT' : '4FT');
            if (el.gateType === 'double') doubleGateWidths.push(wStr);
            else singleGateWidths.push(wStr);
            continue;
        }
        if (el.kind !== 'fence') continue;
        const lf = parseFloat(String(el.lengthFt || '0'));
        if (isNaN(lf) || lf <= 0) continue;
        const mode = el.workMode || (el.style === 'demo' ? 'demo' : 'new');
        const h: FenceHeight = el.heightFt === '4ft' || el.heightFt === '8ft' ? el.heightFt : '6ft';
        const customTag = el.label ? ` ${el.label}` : '';
        if (mode === 'demo' || mode === 'demo_and_build') {
            demoRuns.push(`${lf}FT${customTag}`);
        }
        if (mode !== 'demo') {
            const mat: FenceMaterialKey =
                el.style === 'vinyl' || el.style === 'chainlink' || el.style === 'aluminum' || el.style === 'wood' || el.style === 'custom'
                    ? el.style
                    : 'wood';
            const k = `${mat}__${h}`;
            const list = buildRunsByKey.get(k) || [];
            list.push(`(${lf}FT × ${h.toUpperCase()}${customTag})`);
            buildRunsByKey.set(k, list);
        }
    }

    // 1. Existing Fence Demolition section (when present)
    if (takeoff.totalDemoLF > 0) {
        const demoPrice = Math.round(takeoff.totalDemoLF * rates.demo * 100) / 100;
        const runsNote = demoRuns.length > 0 ? ` — Runs: ${demoRuns.join(' + ')}` : '';
        sections.push({
            id: `cad_${baseTs}_${seq++}`,
            type: 'Fence',
            dimensions: String(takeoff.totalDemoLF),
            selectedItems: ['demolition_fence'],
            description: `Demolition and disposal of existing fence${runsNote}`,
            price: demoPrice
        });
    }

    // 2. New Fence Build sections grouped by Material + Height
    for (const grp of takeoff.groups) {
        const unitPrice = getRateForMaterialHeight(rates, grp.material, grp.heightFt);
        const subtotal = Math.round(grp.totalLF * unitPrice * 100) / 100;
        const runsList = buildRunsByKey.get(`${grp.material}__${grp.heightFt}`) || [];
        const runsDesc = runsList.length > 0 ? ` — ${runsList.join(' + ')}` : '';
        sections.push({
            id: `cad_${baseTs}_${seq++}`,
            type: 'Fence',
            dimensions: String(grp.totalLF),
            selectedItems: [getCatalogItemIdForMaterialHeight(grp.material, grp.heightFt)],
            description: `NEW ${grp.materialName.toUpperCase()} (${grp.heightFt.toUpperCase()})${runsDesc}`,
            price: subtotal
        });
    }

    // 3. Single Gate(s)
    if (takeoff.singleGates > 0) {
        const gPrice = Math.round(takeoff.singleGates * rates.gate_single * 100) / 100;
        const wDesc = singleGateWidths.length > 0 ? singleGateWidths.join(' + ') : '4FT';
        sections.push({
            id: `cad_${baseTs}_${seq++}`,
            type: 'Fence',
            dimensions: String(takeoff.singleGates),
            selectedItems: ['gate_single'],
            description: `SINGLE GATE (${wDesc} × ${takeoff.heightsSummary.toUpperCase()}) — Heavy-duty hinges & latch`,
            price: gPrice
        });
    }

    // 4. Double Gate(s)
    if (takeoff.doubleGates > 0) {
        const gPrice = Math.round(takeoff.doubleGates * rates.gate_double * 100) / 100;
        const wDesc = doubleGateWidths.length > 0 ? doubleGateWidths.join(' + ') : '10FT';
        sections.push({
            id: `cad_${baseTs}_${seq++}`,
            type: 'Fence',
            dimensions: String(takeoff.doubleGates),
            selectedItems: ['gate_double'],
            description: `DOUBLE GATE (${wDesc} × ${takeoff.heightsSummary.toUpperCase()}) — Dual-leaf frame, heavy-duty hinges, latch & drop rod`,
            price: gPrice
        });
    }

    // Build crisp AI estimator context notes so AI generates a 100% coherent formal proposal
    const noteLines: string[] = [];
    noteLines.push('CAD BLUEPRINT MEASUREMENTS & SCOPE:');
    if (takeoff.totalDemoLF > 0) {
        noteLines.push(`- Existing Fence Demolition & Haul-Away: ${takeoff.totalDemoLF} LF${demoRuns.length ? ` (${demoRuns.join(' + ')})` : ''}`);
    }
    for (const grp of takeoff.groups) {
        const runsList = buildRunsByKey.get(`${grp.material}__${grp.heightFt}`) || [];
        noteLines.push(`- New ${grp.materialName} (${grp.heightFt} height): ${grp.totalLF} LF total${runsList.length ? ` — ${runsList.join(' + ')}` : ''} (~${grp.panels} sections)`);
    }
    if (takeoff.totalPosts > 0) {
        noteLines.push(`- Structural Posts set in concrete: ${takeoff.totalPosts} posts total (${takeoff.cornerPosts} corner, ${takeoff.endPosts} end, ${takeoff.linePosts} line, ${takeoff.gatePosts} reinforced gate posts; ~${takeoff.concreteBags} bags concrete)`);
    }
    if (takeoff.singleGates > 0) {
        noteLines.push(`- Single Walk Gate(s): ${takeoff.singleGates} (${singleGateWidths.join(', ')}) × ${takeoff.heightsSummary} with heavy-duty hardware`);
    }
    if (takeoff.doubleGates > 0) {
        noteLines.push(`- Double Drive Gate(s): ${takeoff.doubleGates} (${doubleGateWidths.join(', ')}) × ${takeoff.heightsSummary} with heavy-duty hinges, latch, and drop rod`);
    }
    if (sketchNotes && sketchNotes.trim()) {
        noteLines.push(`- Field Sketch Notes: ${sketchNotes.trim()}`);
    }

    const primaryMaterialLabel = takeoff.groups.length === 1
        ? takeoff.groups[0].materialName
        : 'Residential Fencing';
    const projectTitle = `${primaryMaterialLabel} Installation Proposal`;

    return {
        projectTitle,
        sections,
        aiSpecialNotes: noteLines.join('\n'),
        estimatedTotal: takeoff.grandTotal,
        sketchPhotoUrl
    };
};
