function toAsciiPdf(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function formatBogota(iso) {
  if (!iso) return 'Pendiente';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: 'America/Bogota',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(d);
}

function formatCop(value) {
  const num = Number(value) || 0;
  return '$' + num.toLocaleString('es-CO') + ' COP';
}

function buildSimplePdf(lines) {
  const ops = ['BT', '/F1 11 Tf'];
  let y = 745;

  for (const line of lines) {
    const size = line.size || 11;
    ops.push(`/F1 ${size} Tf`);
    ops.push(`1 0 0 1 48 ${y} Tm`);
    ops.push(`(${toAsciiPdf(line.text)}) Tj`);
    y -= line.gap || 18;
  }
  ops.push('ET');

  const streamContent = ops.join('\n');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(streamContent, 'latin1')} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];

  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += obj;
  }

  const xrefPos = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

export function generatePaymentReportPdf(report, cycle = null) {
  const statusLabel =
    report.status === 'confirmed'
      ? 'CONFIRMADO EN BANCO (OK)'
      : 'PENDIENTE DE VERIFICACION POR NOMINA';

  const lines = [
    { text: 'YAVOY - FORMULARIO DE DESEMBOLSO DIARIO', size: 15, gap: 24 },
    { text: '--------------------------------------------------------------------', size: 10, gap: 18 },
    { text: `ID Reporte: ${report.id}`, size: 11, gap: 18 },
    { text: `Estado: ${statusLabel}`, size: 11, gap: 22 },
    { text: `Tienda: ${report.storeName} (${report.storeId})`, size: 11, gap: 18 },
    { text: `Banco reportado: ${report.bank}`, size: 11, gap: 18 },
    { text: `Ultimas 4 cifras transaccion: ${report.last4}`, size: 13, gap: 22 },
    { text: `Valor desembolso dia anterior: ${formatCop(report.expectedAmount)}`, size: 11, gap: 22 },
    { text: `Fecha envio tienda (Colombia): ${formatBogota(report.submittedAt)}`, size: 11, gap: 18 },
    { text: `Limite 12 horas: ${formatBogota(cycle?.dueAt)}`, size: 11, gap: 18 },
    { text: `Cierre automatico (+5 min gracia): ${formatBogota(cycle?.graceUntil)}`, size: 11, gap: 24 },
    { text: '--------------------------------------------------------------------', size: 10, gap: 18 },
    { text: 'CERTIFICACION DE NOMINA Y DINERO', size: 12, gap: 20 },
    { text: `Verificado por: ${report.confirmedBy || 'Sin aprobar aun'}`, size: 11, gap: 18 },
    { text: `Fecha confirmacion: ${formatBogota(report.confirmedAt)}`, size: 11, gap: 24 },
    { text: 'Nota: La tienda permanece bloqueada si vence el plazo sin OK.', size: 10, gap: 16 },
  ];

  return buildSimplePdf(lines);
}
