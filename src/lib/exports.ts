import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { CafeSettings, OrderRecord } from '../types/cafetina.ts';

export function exportRowsToExcel(
  filenameBase: string,
  sheetName: string,
  headers: string[],
  rows: (string | number | boolean)[][]
): void {
  const safeSheetName = sheetName.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Report';
  const aoa = [headers, ...rows];
  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  const colWidths = headers.map((h, i) => {
    const maxData = rows.reduce((max, r) => Math.max(max, String(r[i] ?? '').length), h.length);
    return { wch: Math.min(42, Math.max(12, maxData + 3)) };
  });
  worksheet['!cols'] = colWidths;
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, safeSheetName);
  XLSX.writeFile(workbook, `${filenameBase}.xlsx`);
}

export function exportMultiTabWorkbookToExcel(
  filenameBase: string,
  tabs: Array<{ name: string; headers: string[]; rows: (string | number | boolean)[][] }>
): void {
  const workbook = XLSX.utils.book_new();
  for (const tab of tabs) {
    const safeName = tab.name.replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Sheet';
    const ws = XLSX.utils.aoa_to_sheet([tab.headers, ...tab.rows]);
    XLSX.utils.book_append_sheet(workbook, ws, safeName);
  }
  XLSX.writeFile(workbook, `${filenameBase}.xlsx`);
}

export function exportReportToPdf(
  filenameBase: string,
  reportTitle: string,
  subtitle: string,
  headers: string[],
  rows: (string | number | boolean)[][],
  summaryLines?: Array<{ label: string; value: string }>
): void {
  const doc = new jsPDF({ orientation: headers.length > 6 ? 'landscape' : 'portrait' });

  doc.setFillColor(59, 35, 20);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 28, 'F');
  doc.setTextColor(250, 246, 240);
  doc.setFontSize(16);
  doc.text('CAFETINA · Cafe ERP & CRM Report', 14, 13);
  doc.setFontSize(10);
  doc.text(`${reportTitle}  |  Generated ${new Date().toLocaleString('en-IN')}`, 14, 21);

  doc.setTextColor(27, 24, 21);
  doc.setFontSize(11);
  doc.text(subtitle, 14, 37);

  let startY = 43;
  if (summaryLines && summaryLines.length > 0) {
    doc.setFontSize(9.5);
    const summaryText = summaryLines.map((s) => `${s.label}: ${s.value}`).join('   ·   ');
    doc.text(summaryText, 14, startY);
    startY += 6;
  }

  autoTable(doc, {
    startY,
    head: [headers],
    body: rows.map((r) => r.map((cell) => String(cell ?? ''))),
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [27, 24, 21],
    },
    headStyles: {
      fillColor: [46, 79, 56],
      textColor: [250, 246, 240],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [250, 246, 240],
    },
  });

  doc.save(`${filenameBase}.pdf`);
}

export function downloadOrderInvoicePdf(order: OrderRecord, settings: CafeSettings): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFillColor(59, 35, 20);
  doc.rect(0, 0, 210, 34, 'F');

  doc.setTextColor(250, 246, 240);
  doc.setFontSize(20);
  doc.text(settings.cafeName || 'CAFETINA', 14, 15);
  doc.setFontSize(9.5);
  doc.text(settings.cafeAddress, 14, 22);
  doc.text(`GSTIN: ${settings.gstin}   |   Ph: ${settings.cafePhone}`, 14, 28);

  doc.setTextColor(27, 24, 21);
  doc.setFontSize(14);
  doc.text(`TAX INVOICE — ${order.orderNumber}`, 14, 46);

  doc.setFontSize(10);
  doc.text(`Customer: ${order.customerName}`, 14, 55);
  doc.text(`Phone: ${order.customerPhone}`, 14, 61);
  doc.text(`Service: ${order.serviceType} (${order.tableOrAddress})`, 14, 67);
  doc.text(`Date: ${new Date(order.createdAt).toLocaleString('en-IN')}`, 120, 55);
  doc.text(`KOT Ref: ${order.kotNumber || '-'}`, 120, 61);
  doc.text(`Payment: ${order.paymentMethod} (${order.paymentStatus})`, 120, 67);

  autoTable(doc, {
    startY: 75,
    head: [['Item Description', 'Qty', 'Rate (INR)', 'Amount (INR)']],
    body: order.items.map((l) => [
      l.name,
      String(l.quantity),
      `Rs. ${l.price}`,
      `Rs. ${l.price * l.quantity}`,
    ]),
    styles: { fontSize: 10, cellPadding: 3.5 },
    headStyles: { fillColor: [59, 35, 20], textColor: [250, 246, 240] },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 130;
  const taxRate = order.taxRate ?? settings.gstRate ?? 5;
  const halfRate = Number((taxRate / 2).toFixed(2));
  const cgst = Math.round(order.tax / 2);
  const sgst = order.tax - cgst;

  doc.setFontSize(10);
  doc.text(`Subtotal: Rs. ${order.subtotal}`, 130, finalY + 10);
  if ((order.discount || 0) > 0) {
    doc.text(
      `Discount${order.discountCode ? ` (${order.discountCode})` : ''}: -Rs. ${order.discount}`,
      130,
      finalY + 16
    );
  }
  doc.text(`CGST (${halfRate}%): Rs. ${cgst}`, 130, finalY + 22);
  doc.text(`SGST (${halfRate}%): Rs. ${sgst}`, 130, finalY + 28);
  doc.setFontSize(12);
  doc.text(`Grand Total: Rs. ${order.total}`, 130, finalY + 37);

  if (order.refundAmount && order.refundAmount > 0) {
    doc.setTextColor(198, 61, 47);
    doc.setFontSize(10);
    doc.text(`Refund Issued: Rs. ${order.refundAmount} (${order.refundReason || 'Order refund'})`, 14, finalY + 46);
  }

  doc.setTextColor(100, 95, 90);
  doc.setFontSize(9);
  doc.text('Thank you for dining with CAFETINA. Good Food. Great Moments.', 14, 280);

  doc.save(`CAFETINA-Invoice-${order.orderNumber}.pdf`);
}

export function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildInvoicePrintHtml(order: OrderRecord, settings: CafeSettings): string {
  const taxRate = order.taxRate ?? settings.gstRate ?? 5;
  const rows = order.items
    .map(
      (i) =>
        `<tr><td>${escapeHtml(i.name)} x${i.quantity}</td><td class="right mono">₹${i.price * i.quantity}</td></tr>`
    )
    .join('');
  return `
    <h2>${escapeHtml(settings.cafeName || 'CAFETINA')}</h2>
    <div style="font-size:11px;color:#555">${escapeHtml(settings.cafeAddress)}<br/>GSTIN: ${escapeHtml(settings.gstin)} · Ph: ${escapeHtml(settings.cafePhone)}</div>
    <div class="line"></div>
    <div style="font-size:12px"><strong>Invoice:</strong> ${escapeHtml(order.orderNumber)}<br/><strong>Guest:</strong> ${escapeHtml(order.customerName)} (${escapeHtml(order.customerPhone)})<br/><strong>Service:</strong> ${escapeHtml(order.serviceType)} · ${escapeHtml(order.tableOrAddress)}<br/><strong>Time:</strong> ${escapeHtml(new Date(order.createdAt).toLocaleString('en-IN'))}</div>
    <div class="line"></div>
    <table><thead><tr><th>Item</th><th class="right">Amt</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="line"></div>
    <table>
      <tr><td>Subtotal</td><td class="right mono">₹${order.subtotal}</td></tr>
      ${(order.discount || 0) > 0 ? `<tr><td>Discount</td><td class="right mono">-₹${order.discount}</td></tr>` : ''}
      <tr><td>GST (${taxRate}%)</td><td class="right mono">₹${order.tax}</td></tr>
      <tr><td><strong>Grand Total (${escapeHtml(order.paymentMethod)})</strong></td><td class="right mono"><strong>₹${order.total}</strong></td></tr>
    </table>
    <div class="line"></div>
    <div style="text-align:center;font-size:11px">Good Food. Great Moments.</div>
  `;
}

export function buildKotPrintHtml(order: OrderRecord): string {
  const rows = order.items
    .map(
      (i) =>
        `<tr><td><strong>${i.quantity}x</strong> ${escapeHtml(i.name)}</td><td class="right">${escapeHtml(i.notes || '')}</td></tr>`
    )
    .join('');
  return `
    <h2>KITCHEN ORDER TICKET</h2>
    <div class="mono" style="font-size:14px"><strong>${escapeHtml(order.kotNumber || order.orderNumber)}</strong> · ${escapeHtml(order.orderNumber)}</div>
    <div style="font-size:12px;margin-top:4px">${escapeHtml(order.serviceType)} · ${escapeHtml(order.tableOrAddress)}<br/>Guest: ${escapeHtml(order.customerName)} · ${escapeHtml(new Date(order.createdAt).toLocaleTimeString('en-IN'))}</div>
    <div class="line"></div>
    <table><tbody>${rows}</tbody></table>
    <div class="line"></div>
  `;
}

export function printHtmlReceiptViaIframe(htmlBody: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(`<!doctype html><html><head><title>CAFETINA Print</title><style>
    body { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; color: #1B1815; padding: 20px; max-width: 360px; margin: 0 auto; }
    h1, h2, h3 { margin: 0 0 6px; }
    .mono { font-family: monospace; }
    .line { border-top: 1px dashed #999; margin: 10px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { text-align: left; padding: 4px 0; }
    .right { text-align: right; }
  </style></head><body>${htmlBody}</body></html>`);
  doc.close();
  iframe.contentWindow?.focus();
  iframe.contentWindow?.print();
  setTimeout(() => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }, 1500);
}

