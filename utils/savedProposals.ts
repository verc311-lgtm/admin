import { supabase } from '../src/supabaseClient';

export type SavedProposalStatus = 'Draft' | 'Sent' | 'Accepted' | 'Contract' | 'Declined';

export interface SavedProposalSection {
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

export interface SavedProposalPhoto {
    id: string;
    dataUrl: string;
    name: string;
    caption: string;
}

export interface SavedProposalSummary {
    id: string;
    proposalNumber: string;
    projectId?: string;
    clientName: string;
    clientAddress: string;
    projectTitle: string;
    division: 'marine' | 'fencing';
    docType: 'proposal' | 'contract';
    status: SavedProposalStatus;
    totalPrice: number;
    sectionsCount: number;
    createdAt: string;
    updatedAt: string;
}

export interface SavedProposalFull extends SavedProposalSummary {
    sections: SavedProposalSection[];
    scopeOfWork: string;
    aiEstimatedTotal: number;
    otherWorkCost: string;
    otherWorkDescription: string;
    showProjectSummary: boolean;
    manualMode: boolean;
    downPaymentEnabled?: boolean;
    downPaymentPercent?: number;
    attachedPhotos: SavedProposalPhoto[];
}

const INDEX_KEY = 'cva_saved_proposals_index_v1';
const ITEM_KEY_PREFIX = 'cva_saved_proposal_item_';

const readLocalIndex = (): SavedProposalSummary[] => {
    try {
        const raw = localStorage.getItem(INDEX_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const writeLocalIndex = (list: SavedProposalSummary[]) => {
    try {
        localStorage.setItem(INDEX_KEY, JSON.stringify(list));
    } catch {}
};

export const readLocalProposalById = (id: string): SavedProposalFull | null => {
    try {
        const raw = localStorage.getItem(`${ITEM_KEY_PREFIX}${id}`);
        if (!raw) return null;
        return JSON.parse(raw) as SavedProposalFull;
    } catch {
        return null;
    }
};

const readLocalItem = readLocalProposalById;

const writeLocalItem = (item: SavedProposalFull) => {
    try {
        localStorage.setItem(`${ITEM_KEY_PREFIX}${item.id}`, JSON.stringify(item));
    } catch {
        // Fallback without photos if localStorage quota is tight
        try {
            localStorage.setItem(
                `${ITEM_KEY_PREFIX}${item.id}`,
                JSON.stringify({ ...item, attachedPhotos: [] })
            );
        } catch {}
    }
};

export const generateProposalNumber = (
    docType: 'proposal' | 'contract',
    existingList: SavedProposalSummary[] = []
): string => {
    const year = new Date().getFullYear();
    const prefix = docType === 'contract' ? `CONT-${year}-` : `PROP-${year}-`;
    let maxSeq = 0;
    for (const p of existingList) {
        const m = String(p.proposalNumber || '').match(/(\d{4})$/);
        if (m) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > maxSeq) maxSeq = n;
        }
    }
    const next = String(maxSeq + 1).padStart(4, '0');
    return `${prefix}${next}`;
};

export const toSummary = (full: SavedProposalFull): SavedProposalSummary => ({
    id: full.id,
    proposalNumber: full.proposalNumber,
    projectId: full.projectId,
    clientName: full.clientName,
    clientAddress: full.clientAddress,
    projectTitle: full.projectTitle,
    division: full.division,
    docType: full.docType,
    status: full.status,
    totalPrice: full.totalPrice,
    sectionsCount: Array.isArray(full.sections) ? full.sections.length : 0,
    createdAt: full.createdAt,
    updatedAt: full.updatedAt
});

/**
 * Fetch lightweight index of all saved proposals/contracts (sorted newest first).
 */
export const listSavedProposals = async (projectId?: string): Promise<SavedProposalSummary[]> => {
    let list: SavedProposalSummary[] = readLocalIndex();
    try {
        const { data, error } = await supabase
            .from('cva_settings')
            .select('value')
            .eq('key', INDEX_KEY)
            .maybeSingle();

        if (!error && data?.value) {
            const parsed = JSON.parse(data.value);
            if (Array.isArray(parsed)) {
                list = parsed;
                writeLocalIndex(list);
            }
        }
    } catch (err) {
        console.warn('Could not fetch saved proposals index from Supabase, using local cache:', err);
    }

    const sorted = [...list].sort(
        (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime()
    );

    if (projectId) {
        return sorted.filter(p => p.projectId === projectId);
    }
    return sorted;
};

/**
 * Load full proposal payload (sections, scope, photos, adjustments) by ID.
 */
export const loadSavedProposalById = async (id: string): Promise<SavedProposalFull | null> => {
    try {
        const { data, error } = await supabase
            .from('cva_settings')
            .select('value')
            .eq('key', `${ITEM_KEY_PREFIX}${id}`)
            .maybeSingle();

        if (!error && data?.value) {
            const parsed = JSON.parse(data.value) as SavedProposalFull;
            writeLocalItem(parsed);
            return parsed;
        }
    } catch (err) {
        console.warn(`Could not fetch saved proposal ${id} from Supabase, using local cache:`, err);
    }
    return readLocalItem(id);
};

/**
 * Save or update a proposal/contract in Supabase + localStorage cache.
 */
export const saveProposalRecord = async (
    proposal: SavedProposalFull
): Promise<{ success: boolean; record: SavedProposalFull; index: SavedProposalSummary[]; error?: string }> => {
    const now = new Date().toISOString();
    const record: SavedProposalFull = {
        ...proposal,
        createdAt: proposal.createdAt || now,
        updatedAt: now,
        sectionsCount: Array.isArray(proposal.sections) ? proposal.sections.length : 0
    };

    // Always cache locally immediately
    writeLocalItem(record);

    // Fetch latest remote index so we never overwrite another user's saved quotes
    let currentIndex = await listSavedProposals();
    const summary = toSummary(record);
    const existingIdx = currentIndex.findIndex(p => p.id === record.id);
    if (existingIdx >= 0) {
        currentIndex[existingIdx] = summary;
    } else {
        currentIndex = [summary, ...currentIndex];
    }

    // Sort newest first
    currentIndex.sort(
        (a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime()
    );
    writeLocalIndex(currentIndex);

    try {
        const { error: itemErr } = await supabase
            .from('cva_settings')
            .upsert({
                key: `${ITEM_KEY_PREFIX}${record.id}`,
                value: JSON.stringify(record)
            });

        if (itemErr) {
            return { success: false, record, index: currentIndex, error: itemErr.message };
        }

        const { error: idxErr } = await supabase
            .from('cva_settings')
            .upsert({
                key: INDEX_KEY,
                value: JSON.stringify(currentIndex)
            });

        if (idxErr) {
            return { success: false, record, index: currentIndex, error: idxErr.message };
        }

        return { success: true, record, index: currentIndex };
    } catch (err: any) {
        return { success: false, record, index: currentIndex, error: err?.message || 'Cloud sync failed' };
    }
};

/**
 * Delete a saved proposal from both Supabase and localStorage.
 */
export const deleteProposalRecord = async (
    id: string
): Promise<{ success: boolean; index: SavedProposalSummary[]; error?: string }> => {
    try {
        localStorage.removeItem(`${ITEM_KEY_PREFIX}${id}`);
    } catch {}

    let currentIndex = await listSavedProposals();
    currentIndex = currentIndex.filter(p => p.id !== id);
    writeLocalIndex(currentIndex);

    try {
        await supabase.from('cva_settings').delete().eq('key', `${ITEM_KEY_PREFIX}${id}`);
        const { error } = await supabase
            .from('cva_settings')
            .upsert({ key: INDEX_KEY, value: JSON.stringify(currentIndex) });

        if (error) {
            return { success: false, index: currentIndex, error: error.message };
        }
        return { success: true, index: currentIndex };
    } catch (err: any) {
        return { success: false, index: currentIndex, error: err?.message || 'Delete failed' };
    }
};
