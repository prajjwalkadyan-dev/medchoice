import QRCode from 'qrcode';

export interface QrMatrixData {
  /** Number of modules per side excluding quiet zone. */
  moduleCount: number;
  /** Number of quiet-zone modules on each edge. */
  quietZone: number;
  /** Total viewBox grid dimension (moduleCount + quietZone * 2). */
  totalModules: number;
  /** Dark module coordinates in [quietZone, quietZone + moduleCount - 1]. */
  cells: { x: number; y: number }[];
}

export function buildQrMatrix(
  value: string,
  quietZone = 2
): QrMatrixData {
  const payload = value.trim() || 'MEDCHOICE-UNSPECIFIED';
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
  const moduleCount = qr.modules.size;
  const cells: { x: number; y: number }[] = [];

  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (qr.modules.get(row, col)) {
        cells.push({ x: col + quietZone, y: row + quietZone });
      }
    }
  }

  return {
    moduleCount,
    quietZone,
    totalModules: moduleCount + quietZone * 2,
    cells,
  };
}

export function buildQrSvgMarkup(value: string, targetPx = 96): string {
  const { totalModules, cells } = buildQrMatrix(value, 2);
  const rects = cells
    .map(
      (c) =>
        `<rect x="${c.x}" y="${c.y}" width="1" height="1" fill="#102A56" />`
    )
    .join('');

  return `<svg width="${targetPx}" height="${targetPx}" viewBox="0 0 ${totalModules} ${totalModules}" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${totalModules}" height="${totalModules}" fill="#FFFFFF" />${rects}</svg>`;
}
