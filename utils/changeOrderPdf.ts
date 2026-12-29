import { jsPDF } from 'jspdf';

export interface ProjectChangeOrder {
    id: string;
    number: string;
    title?: string;
    description: string;
    scopeOfWork?: string;
    sections?: any[];
    price: number;
    additionalDays: number;
    status: 'Pending' | 'Approved' | 'Declined';
    createdAt?: string;
    approvedDate?: string;
    approvedBy?: string;
    division?: 'marine' | 'fencing';
    aiProposalId?: string;
}

const formatUSD = (val: number, forceDecimals = true): string => {
    const n = Number(val) || 0;
    return n.toLocaleString(
        'en-US',
        forceDecimals
            ? { minimumFractionDigits: 2, maximumFractionDigits: 2 }
            : { minimumFractionDigits: 0, maximumFractionDigits: 2 }
    );
};

const numberToEnglishWords = (num: number): string => {
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
        'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

    const convertGroup = (n: number): string => {
        if (n === 0) return '';
        if (n < 20) return ones[n];
        if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + ones[n % 10] : '');
        return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' ' + convertGroup(n % 100) : '');
    };

    const dollars = Math.floor(Math.abs(num));
    const cents = Math.round((Math.abs(num) - dollars) * 100);

    let words = '';
    if (dollars === 0) {
        words = 'Zero';
    } else {
        const millions = Math.floor(dollars / 1000000);
        const thousands = Math.floor((dollars % 1000000) / 1000);
        const remainder = dollars % 1000;
        const parts: string[] = [];
        if (millions > 0) parts.push(convertGroup(millions) + ' Million');
        if (thousands > 0) parts.push(convertGroup(thousands) + ' Thousand');
        if (remainder > 0) parts.push(convertGroup(remainder));
        words = parts.join(' ');
    }

    const centsStr = cents > 0 ? ` and ${cents}/100` : ' and 00/100';
    return `${words} Dollars${centsStr}`;
};

const parseInlineBold = (text: string): { text: string; bold: boolean }[] => {
    const parts: { text: string; bold: boolean }[] = [];
    const regex = /\*\*(.+?)\*\*/g;
    let lastIdx = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
        if (m.index > lastIdx) parts.push({ text: text.slice(lastIdx, m.index), bold: false });
        parts.push({ text: m[1], bold: true });
        lastIdx = regex.lastIndex;
    }
    if (lastIdx < text.length) parts.push({ text: text.slice(lastIdx), bold: false });
    return parts.length > 0 ? parts : [{ text, bold: false }];
};

const cleanFencingText = (text: string, isFencing: boolean): string => {
    if (!isFencing) return text;
    return text
        .replace(/Coastal VA Marine Construction LLC/gi, 'Coastal VA Fencing')
        .replace(/Coastal VA Marine Construction/gi, 'Coastal VA Fencing')
        .replace(/\(?Commonwealth of Virginia (?:DPOR )?Class A Contractor Lic #2705188660,?\s*100% Fully Licensed & Insured\)?/gi, '(100% Fully Insured)')
        .replace(/\(?VA Class A Lic #2705188660 • 100% Fully Insured\)?/gi, '(100% Fully Insured)')
        .replace(/Class A Lic #2705188660/gi, '100% Fully Insured')
        .replace(/Lic #2705188660/gi, '');
};

const createPdfBrandHelpers = (doc: jsPDF, isFencing: boolean, subtitle: string) => {
    const width = doc.internal.pageSize.getWidth();
    const height = doc.internal.pageSize.getHeight();
    const margin = 18;

    const NAVY: [number, number, number] = [10, 25, 47];
    const CYAN: [number, number, number] = [0, 180, 216];
    const EMERALD: [number, number, number] = [16, 185, 129];
    const BLACK: [number, number, number] = [15, 23, 42];
    const BODY: [number, number, number] = [55, 65, 81];
    const LABEL: [number, number, number] = [148, 163, 184];
    const LINE: [number, number, number] = [226, 232, 240];
    const accentColor: [number, number, number] = isFencing ? EMERALD : CYAN;

    const drawHeader = () => {
        doc.setFillColor(NAVY[0], NAVY[1], NAVY[2]);
        doc.rect(0, 0, width, 32, 'F');
        doc.setFillColor(accentColor[0], accentColor[1], accentColor[2]);
        doc.rect(0, 32, width, 1.2, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(15.5);
        doc.setTextColor(255, 255, 255);
        doc.text(isFencing ? 'COASTAL VA FENCING' : 'COASTAL VA MARINE CONSTRUCTION', margin, 14.5);

        const rightEdge = width - margin;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(148, 163, 184);
        doc.text(new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), rightEdge, 14.5, { align: 'right' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
        doc.text(subtitle.toUpperCase(), margin, 22.5);

        const licenseText = isFencing ? '100% FULLY INSURED' : 'VA CLASS A LIC #2705188660 • 100% FULLY INSURED';
        doc.setFontSize(7.2);
        doc.setTextColor(203, 213, 225);
        doc.text(licenseText, rightEdge, 22.5, { align: 'right' });
    };

    const drawFooter = () => {
        doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
        doc.setLineWidth(0.3);
        doc.line(margin, height - 15, width - margin, height - 15);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(LABEL[0], LABEL[1], LABEL[2]);
        doc.text(
            isFencing
                ? 'Coastal VA Fencing  •  100% Fully Insured  •  Chesapeake & Hampton Roads, VA'
                : 'Coastal VA Marine Construction LLC  •  VA Class A Lic #2705188660  •  100% Licensed & Insured',
            margin,
            height - 10
        );
        doc.text(`Page ${doc.getNumberOfPages()}`, width - margin, height - 10, { align: 'right' });
    };

    const renderScopeText = (rawText: string, startY: number): number => {
        let y = startY;
        const headingRegex = /^(PROJECT:|SCOPE OF WORK:|CONTRACT AGREEMENT & SCOPE OF WORK:|CHANGE ORDER|APPROVED CHANGE ORDER|EXECUTIVE OVERVIEW:|SITE PREPARATION|QUALITY ASSURANCE|PROJECT INCLUSIONS:|PROJECT EXCLUSIONS:|STANDARD EXCLUSIONS:|PAYMENT TERMS:|OPTION\s+\d+|SECTION\s+\d+|\d+\s*[-.:]\s+[A-Z])/i;
        const lines = cleanFencingText(rawText || '', isFencing).split('\n');

        for (const rawLine of lines) {
            const trimmed = rawLine.trim();
            if (!trimmed) {
                y += 2.2;
                continue;
            }
            const isBullet = trimmed.startsWith('- ') || trimmed.startsWith('• ');
            const withoutBullet = isBullet ? trimmed.replace(/^[-•]\s*/, '') : trimmed;
            const stripped = withoutBullet.replace(/\*\*/g, '').trim();
            const isHeading = !isBullet && headingRegex.test(stripped);

            if (isHeading) {
                if (y > height - 28) {
                    drawFooter();
                    doc.addPage();
                    drawHeader();
                    y = 44;
                }
                y += 2;
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(9.5);
                doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
                const wrapped = doc.splitTextToSize(stripped, width - margin * 2);
                doc.text(wrapped, margin, y);
                y += wrapped.length * 4.5 + 1.5;
                continue;
            }

            const textX = isBullet ? margin + 4.5 : margin;
            const maxLineW = width - margin - textX;
            const segments = parseInlineBold(withoutBullet);
            const tokens: { word: string; bold: boolean }[] = [];
            segments.forEach(seg => {
                seg.text.split(/(\s+)/).filter(p => p.length > 0).forEach(p => tokens.push({ word: p, bold: seg.bold }));
            });

            doc.setFontSize(8.5);
            const builtLines: { word: string; bold: boolean }[][] = [];
            let curLine: { word: string; bold: boolean }[] = [];
            let curW = 0;

            for (const tok of tokens) {
                doc.setFont('helvetica', tok.bold ? 'bold' : 'normal');
                const tokW = doc.getTextWidth(tok.word);
                if (curLine.length > 0 && curW + tokW > maxLineW && tok.word.trim().length > 0) {
                    builtLines.push(curLine);
                    curLine = [tok];
                    curW = tokW;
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
                    y = 44;
                    doc.setFontSize(8.5);
                }
                if (isBullet && lIdx === 0) {
                    doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
                    doc.setFont('helvetica', 'bold');
                    doc.text('•', margin + 0.8, y);
                }
                let cursorX = textX;
                for (const tok of builtLines[lIdx]) {
                    doc.setFont('helvetica', tok.bold ? 'bold' : 'normal');
                    const c = tok.bold ? NAVY : BODY;
                    doc.setTextColor(c[0], c[1], c[2]);
                    doc.text(tok.word, cursorX, y);
                    cursorX += doc.getTextWidth(tok.word);
                }
                y += 4.2;
            }
        }
        return y;
    };

    return { width, height, margin, NAVY, BLACK, BODY, LABEL, LINE, EMERALD, accentColor, drawHeader, drawFooter, renderScopeText };
};

export interface ChangeOrderPdfParams {
    projectId: string;
    clientName: string;
    clientAddress: string;
    division: 'marine' | 'fencing';
    contractNumber?: string;
    originalContractAmount: number;
    previousApprovedCOsTotal: number;
    changeOrder: ProjectChangeOrder;
}

/**
 * Generates a formal standalone Change Order PDF with clear APPROVED or PENDING APPROVAL badge
 * and exact financial reconciliation against the Original Contract.
 */
export const exportChangeOrderPDF = (params: ChangeOrderPdfParams) => {
    const {
        projectId,
        clientName,
        clientAddress,
        division,
        contractNumber,
        originalContractAmount,
        previousApprovedCOsTotal,
        changeOrder
    } = params;
    const isFencing = division === 'fencing';
    const isApproved = changeOrder.status === 'Approved';

    const doc = new jsPDF({ format: 'letter', unit: 'mm' });
    const brand = createPdfBrandHelpers(
        doc,
        isFencing,
        `Contract Change Order • ${changeOrder.number}`
    );
    const { width, height, margin, NAVY, BLACK, BODY, LABEL, LINE, EMERALD, accentColor, drawHeader, drawFooter, renderScopeText } = brand;

    drawHeader();
    let y = 42;

    // Client info block + Status Badge
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(LABEL[0], LABEL[1], LABEL[2]);
    doc.text('PREPARED FOR:', margin, y);
    doc.text('CHANGE ORDER DETAILS:', width / 2 + 6, y);
    y += 5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
    doc.text(clientName || 'Valued Client', margin, y);
    doc.text(`${changeOrder.number} — ${contractNumber || projectId}`, width / 2 + 6, y);
    y += 4.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(BODY[0], BODY[1], BODY[2]);
    const addrLines = doc.splitTextToSize(clientAddress || 'Project Site Address', width / 2 - margin - 6);
    doc.text(addrLines, margin, y);

    // Status Stamp Badge on right
    if (isApproved) {
        doc.setFillColor(209, 250, 229);
        doc.setDrawColor(16, 185, 129);
        doc.roundedRect(width / 2 + 6, y - 3.5, 76, 9, 2, 2, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(6, 95, 70);
        doc.text(`APPROVED${changeOrder.approvedDate ? ` • ${changeOrder.approvedDate}` : ''}`, width / 2 + 44, y + 2.2, { align: 'center' });
    } else {
        doc.setFillColor(254, 243, 199);
        doc.setDrawColor(245, 158, 11);
        doc.roundedRect(width / 2 + 6, y - 3.5, 76, 9, 2, 2, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(146, 64, 14);
        doc.text(changeOrder.status === 'Declined' ? 'DECLINED' : 'PENDING CLIENT APPROVAL', width / 2 + 44, y + 2.2, { align: 'center' });
    }

    y += Math.max(addrLines.length * 4.2, 8) + 6;
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.line(margin, y, width - margin, y);
    y += 7;

    // Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
    doc.text(
        (changeOrder.title || `CHANGE ORDER ${changeOrder.number}`).toUpperCase(),
        margin,
        y
    );
    y += 7;

    // Financial Reconciliation Box
    const newRevisedTotal = originalContractAmount + previousApprovedCOsTotal + (Number(changeOrder.price) || 0);
    const boxW = width - margin * 2;
    const rows: [string, string, boolean][] = [
        ['Original Contract Sum', `$${formatUSD(originalContractAmount)}`, false],
        ...(previousApprovedCOsTotal !== 0
            ? [['Previously Approved Change Orders', `${previousApprovedCOsTotal >= 0 ? '+' : '-'}$${formatUSD(Math.abs(previousApprovedCOsTotal))}`, false] as [string, string, boolean]]
            : []),
        [`This Change Order (${changeOrder.number})${changeOrder.additionalDays > 0 ? ` • +${changeOrder.additionalDays} Day(s)` : ''}`, `${changeOrder.price >= 0 ? '+' : '-'}$${formatUSD(Math.abs(changeOrder.price))}`, false],
        ['NEW REVISED CONTRACT TOTAL', `$${formatUSD(newRevisedTotal)}`, true]
    ];

    const rowH = 7.5;
    const totalBoxH = rows.length * rowH + 2;
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, y, boxW, totalBoxH, 2.5, 2.5, 'FD');

    let ry = y + 1;
    rows.forEach(([label, val, isTotal], idx) => {
        if (isTotal) {
            doc.setFillColor(NAVY[0], NAVY[1], NAVY[2]);
            doc.rect(margin, ry, boxW, rowH + 1, 'F');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(9.5);
            doc.setTextColor(255, 255, 255);
            doc.text(label, margin + 4, ry + 5.5);
            doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
            doc.text(val, width - margin - 4, ry + 5.5, { align: 'right' });
        } else {
            doc.setFont('helvetica', idx === rows.length - 2 ? 'bold' : 'normal');
            doc.setFontSize(8.8);
            doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
            doc.text(label, margin + 4, ry + 5.2);
            doc.setTextColor(idx === rows.length - 2 ? EMERALD[0] : BLACK[0], idx === rows.length - 2 ? 120 : BLACK[1], idx === rows.length - 2 ? 80 : BLACK[2]);
            doc.text(val, width - margin - 4, ry + 5.2, { align: 'right' });
            doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
            doc.line(margin, ry + rowH, width - margin, ry + rowH);
        }
        ry += rowH;
    });

    y += totalBoxH + 8;

    // Scope of Work
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
    doc.text('DESCRIPTION & SCOPE OF CHANGE ORDER WORK:', margin, y);
    y += 5.5;

    const scopeBody = changeOrder.scopeOfWork?.trim()
        ? changeOrder.scopeOfWork.trim()
        : `- ${changeOrder.description}`;
    y = renderScopeText(scopeBody, y);
    y += 8;

    // Approval & Signature Box
    if (y + 42 > height - 22) {
        drawFooter();
        doc.addPage();
        drawHeader();
        y = 46;
    }

    const tblW = width - margin * 2;
    const clause = isApproved
        ? `APPROVED CHANGE ORDER AUTHORIZATION: This Change Order (${changeOrder.number}) was APPROVED${changeOrder.approvedDate ? ` on ${changeOrder.approvedDate}` : ''}${changeOrder.approvedBy ? ` by ${changeOrder.approvedBy}` : ''}. All other terms, conditions, and 10% retainage provisions of the original contract remain in full force and effect. New revised contract sum: $${formatUSD(newRevisedTotal)} (${numberToEnglishWords(newRevisedTotal)}).`
        : `AUTHORIZATION: Upon signature below, the Client authorizes the additional work described in ${changeOrder.number} for the sum of $${formatUSD(changeOrder.price)}, bringing the revised contract total to $${formatUSD(newRevisedTotal)} (${numberToEnglishWords(newRevisedTotal)}). All terms of the original agreement remain in full effect.`;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const clauseLines = doc.splitTextToSize(clause, tblW - 8);
    const clauseH = clauseLines.length * 3.8 + 6;
    const sigH = 26;

    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.rect(margin, y, tblW, clauseH + sigH);
    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
    doc.text(clauseLines, margin + 4, y + 4.5);

    const sigY = y + clauseH;
    doc.line(margin, sigY, margin + tblW, sigY);
    doc.line(margin + tblW / 2, sigY, margin + tblW / 2, sigY + sigH);

    doc.setFontSize(8);
    doc.text('Client Approval Signature', margin + 4, sigY + 5.5);
    doc.text(isFencing ? 'Coastal VA Fencing Representative' : 'Coastal VA Marine Representative', margin + tblW / 2 + 4, sigY + 5.5);
    if (isApproved && changeOrder.approvedBy) {
        doc.setFont('helvetica', 'italic');
        doc.setTextColor(6, 95, 70);
        doc.text(`Approved: ${changeOrder.approvedBy}`, margin + 4, sigY + 13);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
    }
    doc.line(margin, sigY + 17, margin + tblW, sigY + 17);
    doc.text(`Date: ${isApproved && changeOrder.approvedDate ? changeOrder.approvedDate : ''}`, margin + 4, sigY + 23);
    doc.text(`Date: ${new Date().toLocaleDateString('en-US')}`, margin + tblW / 2 + 4, sigY + 23);

    drawFooter();

    const safeClient = (clientName || projectId).replace(/[\\/:*?"<>|]/g, '').trim();
    doc.save(`${changeOrder.number}_${isApproved ? 'APPROVED_' : ''}${safeClient}.pdf`);
};

export interface RevisedContractPdfParams {
    projectId: string;
    clientName: string;
    clientAddress: string;
    division: 'marine' | 'fencing';
    contractNumber?: string;
    projectTitle?: string;
    originalContractAmount: number;
    originalContractScope?: string;
    approvedChangeOrders: ProjectChangeOrder[];
    downPaymentEnabled?: boolean;
    downPaymentPercent?: number;
    clientSignature?: string;
    contractSignedDate?: string;
}

/**
 * Generates the COMPLETE REVISED CONTRACT & AGREEMENT PDF:
 * Original Contract Scope + Approved Change Order Addendum(s) + Combined Financial & Legal Terms.
 */
export const exportRevisedContractPDF = (params: RevisedContractPdfParams) => {
    const {
        projectId,
        clientName,
        clientAddress,
        division,
        contractNumber,
        projectTitle,
        originalContractAmount,
        originalContractScope,
        approvedChangeOrders,
        downPaymentEnabled = false,
        downPaymentPercent = 10,
        clientSignature,
        contractSignedDate
    } = params;

    const isFencing = division === 'fencing';
    const doc = new jsPDF({ format: 'letter', unit: 'mm' });
    const brand = createPdfBrandHelpers(
        doc,
        isFencing,
        isFencing
            ? 'Revised Fencing Contract & Approved Change Order(s)'
            : 'Revised Marine Contract & Approved Change Order(s)'
    );
    const { width, height, margin, NAVY, BLACK, BODY, LABEL, LINE, accentColor, drawHeader, drawFooter, renderScopeText } = brand;

    const approvedTotal = approvedChangeOrders.reduce((s, c) => s + (Number(c.price) || 0), 0);
    const totalAdditionalDays = approvedChangeOrders.reduce((s, c) => s + (Number(c.additionalDays) || 0), 0);
    const revisedTotal = originalContractAmount + approvedTotal;
    const safeDownPct = downPaymentEnabled ? Math.max(1, Math.min(90, Number(downPaymentPercent) || 10)) : 0;
    const downPaymentAmount = safeDownPct > 0 ? revisedTotal * (safeDownPct / 100) : 0;
    const retainageAmount = revisedTotal * 0.10;
    const wordsTotal = numberToEnglishWords(revisedTotal);

    // ════════════════════════════════════
    // PAGE 1 — ORIGINAL CONTRACT SCOPE + APPROVED CHANGE ORDERS ADDENDUM
    // ════════════════════════════════════
    drawHeader();
    let y = 42;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(LABEL[0], LABEL[1], LABEL[2]);
    doc.text('CLIENT & PROJECT SITE:', margin, y);
    doc.text('CONTRACT STATUS:', width / 2 + 8, y);
    y += 5;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
    doc.text(clientName || 'Valued Client', margin, y);

    // Green APPROVED badge
    doc.setFillColor(209, 250, 229);
    doc.setDrawColor(16, 185, 129);
    doc.roundedRect(width / 2 + 8, y - 4, 74, 8.5, 2, 2, 'FD');
    doc.setFontSize(8);
    doc.setTextColor(6, 95, 70);
    doc.text(`REVISED CONTRACT • ${approvedChangeOrders.length} CO APPROVED`, width / 2 + 45, y + 1.5, { align: 'center' });

    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(BODY[0], BODY[1], BODY[2]);
    doc.text(clientAddress || 'Project Site Location', margin, y);
    doc.text(`Ref: ${contractNumber || projectId}${contractSignedDate ? ` • Signed: ${contractSignedDate}` : ''}`, width / 2 + 8, y + 1.5);
    y += 7;

    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.line(margin, y, width - margin, y);
    y += 7;

    // Document Title
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
    doc.text(
        `${(projectTitle || (isFencing ? 'FENCING INSTALLATION CONTRACT' : 'MARINE CONSTRUCTION CONTRACT')).toUpperCase()} — REVISED`,
        margin,
        y
    );
    y += 7;

    // Section A: Original Contract Scope of Work
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y - 4, width - margin * 2, 7.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
    doc.text(`PART 1 — ORIGINAL CONTRACT SCOPE ($${formatUSD(originalContractAmount)})`, margin + 3, y + 1.2);
    y += 7.5;

    const baseScope = originalContractScope && originalContractScope.trim().length > 0
        ? originalContractScope.trim()
        : `Original contract agreement for ${projectTitle || (isFencing ? 'fencing installation services' : 'marine construction services')} at ${clientAddress || 'client site'} in the amount of $${formatUSD(originalContractAmount)}.`;
    y = renderScopeText(baseScope, y);
    y += 6;

    // Section B: Approved Change Order(s) Addendum
    if (y > height - 45) {
        drawFooter();
        doc.addPage();
        drawHeader();
        y = 44;
    }

    doc.setFillColor(209, 250, 229);
    doc.setDrawColor(16, 185, 129);
    doc.rect(margin, y - 4, width - margin * 2, 8, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(6, 95, 70);
    doc.text(
        `PART 2 — APPROVED CHANGE ORDER ADDENDUM (+$${formatUSD(approvedTotal)})`,
        margin + 3,
        y + 1.4
    );
    y += 8.5;

    approvedChangeOrders.forEach((co) => {
        if (y > height - 35) {
            drawFooter();
            doc.addPage();
            drawHeader();
            y = 44;
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
        const coHeader = `${co.number}: ${(co.title || co.description || 'Approved Change Order').slice(0, 75)}`;
        doc.text(coHeader, margin, y);
        doc.setTextColor(6, 95, 70);
        doc.text(
            `${co.price >= 0 ? '+' : '-'}$${formatUSD(Math.abs(co.price))}`,
            width - margin,
            y,
            { align: 'right' }
        );
        y += 4.2;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(16, 185, 129);
        doc.text(
            `STATUS: APPROVED${co.approvedDate ? ` ON ${co.approvedDate}` : ''}${co.approvedBy ? ` BY ${co.approvedBy.toUpperCase()}` : ''}${co.additionalDays > 0 ? `  •  +${co.additionalDays} ADDITIONAL DAY(S)` : ''}`,
            margin,
            y
        );
        y += 4.8;

        const coText = co.scopeOfWork?.trim() ? co.scopeOfWork.trim() : `- ${co.description}`;
        y = renderScopeText(coText, y);
        y += 5;
    });

    drawFooter();

    // ════════════════════════════════════
    // FINAL PAGE — REVISED CONTRACT FINANCIALS, PAYMENT TERMS & SIGNATURES
    // ════════════════════════════════════
    doc.addPage();
    drawHeader();
    y = 48;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
    doc.text(
        isFencing ? 'REVISED FENCING CONTRACT SUMMARY & AGREEMENT' : 'REVISED CONTRACT SUMMARY & AGREEMENT',
        width / 2,
        y,
        { align: 'center' }
    );
    y += 4;
    doc.setDrawColor(accentColor[0], accentColor[1], accentColor[2]);
    doc.setLineWidth(0.6);
    doc.line(width / 2 - 48, y, width / 2 + 48, y);
    doc.setLineWidth(0.2);
    y += 10;

    // Itemized Original + Approved COs Financial Table
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(LABEL[0], LABEL[1], LABEL[2]);
    doc.text('CONTRACT COMPONENT', margin, y);
    doc.text('STATUS', width - margin - 46, y, { align: 'right' });
    doc.text('AMOUNT', width - margin, y, { align: 'right' });
    y += 3;
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.line(margin, y, width - margin, y);
    y += 5.5;

    // Original Contract row
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
    doc.text(`Original Contract Agreement (${contractNumber || projectId})`, margin, y);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(BODY[0], BODY[1], BODY[2]);
    doc.text('ORIGINAL', width - margin - 46, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
    doc.text(`$${formatUSD(originalContractAmount)}`, width - margin, y, { align: 'right' });
    y += 6.5;

    // Each Approved Change Order row
    approvedChangeOrders.forEach((co) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
        const label = `${co.number} — ${(co.title || co.description || 'Change Order').slice(0, 56)}`;
        doc.text(label, margin, y);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);
        doc.setTextColor(6, 95, 70);
        doc.text(`APPROVED${co.approvedDate ? ` (${co.approvedDate})` : ''}`, width - margin - 46, y, { align: 'right' });

        doc.setFontSize(9);
        doc.text(`${co.price >= 0 ? '+' : '-'}$${formatUSD(Math.abs(co.price))}`, width - margin, y, { align: 'right' });
        y += 6;
    });

    // Revised Total highlight bar
    y += 1.5;
    doc.setFillColor(NAVY[0], NAVY[1], NAVY[2]);
    doc.roundedRect(margin, y, width - margin * 2, 10, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text(
        `NEW REVISED CONTRACT TOTAL${totalAdditionalDays > 0 ? ` (+${totalAdditionalDays} Days)` : ''}`,
        margin + 4,
        y + 6.5
    );
    doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
    doc.text(`$${formatUSD(revisedTotal)}`, width - margin - 4, y + 6.5, { align: 'right' });
    y += 16;

    // Payment Terms
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(NAVY[0], NAVY[1], NAVY[2]);
    doc.text('Revised Payment Terms:', margin, y);
    y += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(BODY[0], BODY[1], BODY[2]);

    if (safeDownPct > 0) {
        const dpLines = doc.splitTextToSize(
            `1. Down Payment (${safeDownPct}%): A ${safeDownPct}% upfront down payment ($${formatUSD(downPaymentAmount)}) applies to the contract agreement.`,
            width - margin * 2
        );
        doc.text(dpLines, margin, y);
        y += dpLines.length * 4.2 + 2;
    }

    const progLines = doc.splitTextToSize(
        `${safeDownPct > 0 ? '2. ' : ''}Progressive Payments: Remaining work (including approved Change Orders) will be billed progressively based on percentage completed. Invoices are issued every Thursday, with payment due on Friday.`,
        width - margin * 2
    );
    doc.text(progLines, margin, y);
    y += progLines.length * 4.2 + 2;

    const retLines = doc.splitTextToSize(
        `${safeDownPct > 0 ? '3. ' : ''}Final Retainage (10%): A 10% retainage of the revised contract total ($${formatUSD(retainageAmount)}) will be withheld until completion of final inspection and 100% Client satisfaction.`,
        width - margin * 2
    );
    doc.text(retLines, margin, y);
    y += retLines.length * 4.2 + 6;

    // Formal Legal Contract Agreement Table
    if (y + 88 > height - 20) {
        drawFooter();
        doc.addPage();
        drawHeader();
        y = 48;
    }

    const tblX = margin;
    const tblW = width - margin * 2;
    const row1H = 9;
    const row2H = 9;
    const legalText = "This Revised Contract Agreement incorporates the Original Contract and all Approved Change Orders listed above. All work will be completed in a professional manner according to industry standards. Any further alteration or deviation involving extra costs will require a separate written Change Order. In any legal action to enforce this agreement, the prevailing party shall recover reasonable attorney's fees and litigation costs.";
    const legalLines = doc.splitTextToSize(legalText, tblW - 8);
    const row3H = legalLines.length * 3.8 + 6;

    const retainClause = `Revised Contract & Retainage Terms: Original Contract ($${formatUSD(originalContractAmount)}) + Approved Change Orders ($${formatUSD(approvedTotal)}) = Revised Total of $${formatUSD(revisedTotal)}. A 10% retainage ($${formatUSD(retainageAmount)}) shall be withheld until final inspection and 100% Client satisfaction.`;
    const retainLines = doc.splitTextToSize(retainClause, tblW - 8);
    const row4H = retainLines.length * 3.8 + 6;

    const row5H = 19;
    const row6H = 10;
    const totalTblH = row1H + row2H + row3H + row4H + row5H + row6H;

    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.setLineWidth(0.4);
    doc.rect(tblX, y, tblW, totalTblH);

    let rowY = y;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
    doc.text(
        `The Client agrees to pay the revised total sum of $${formatUSD(revisedTotal)} (Original + Approved Change Orders).`,
        tblX + 4,
        rowY + 6
    );
    rowY += row1H;
    doc.line(tblX, rowY, tblX + tblW, rowY);

    doc.setFillColor(241, 245, 249);
    doc.rect(tblX, rowY, tblW, row2H, 'F');
    doc.text(wordsTotal, tblX + 4, rowY + 6);
    rowY += row2H;
    doc.line(tblX, rowY, tblX + tblW, rowY);

    doc.setFontSize(7.5);
    doc.text(legalLines, tblX + 4, rowY + 4.5);
    rowY += row3H;
    doc.line(tblX, rowY, tblX + tblW, rowY);

    doc.text(retainLines, tblX + 4, rowY + 4.5);
    rowY += row4H;
    doc.line(tblX, rowY, tblX + tblW, rowY);

    const halfW = tblW / 2;
    doc.line(tblX + halfW, rowY, tblX + halfW, rowY + row5H + row6H);
    doc.setFontSize(8);
    doc.text('Client Signature', tblX + 4, rowY + 5.5);
    doc.text(isFencing ? 'Coastal VA Fencing Signature' : 'Coastal VA Marine Signature', tblX + halfW + 4, rowY + 5.5);
    if (clientSignature) {
        doc.setFont('helvetica', 'italic');
        doc.setTextColor(6, 95, 70);
        doc.text(clientSignature, tblX + 4, rowY + 13);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
    }
    rowY += row5H;
    doc.line(tblX, rowY, tblX + tblW, rowY);

    doc.text(`Date: ${contractSignedDate || ''}`, tblX + 4, rowY + 6.5);
    doc.text(`Date: ${new Date().toLocaleDateString('en-US')}`, tblX + halfW + 4, rowY + 6.5);

    drawFooter();

    const safeClient = (clientName || projectId).replace(/[\\/:*?"<>|]/g, '').trim();
    doc.save(`Revised_Contract_${contractNumber || projectId}_${safeClient}.pdf`);
};
