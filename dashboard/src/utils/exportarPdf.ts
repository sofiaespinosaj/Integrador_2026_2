export interface ColumnaPdf<T> {
  /** Encabezado visible en la tabla del PDF */
  header: string;
  /** Función que extrae y formatea el valor de la celda para cada fila */
  accessor: (fila: T) => string | number | null | undefined;
  /** Alineación opcional de la columna */
  align?: 'left' | 'center' | 'right';
  /** Peso o ancho relativo opcional de la columna */
  cellWidth?: number;
}

export interface OpcionesExportacionPdf<T> {
  /** Título dinámico según la vista (ej. "Reporte de Conductores Registrados") */
  titulo: string;
  /** Subtítulo o resumen de los filtros activos en pantalla */
  subtituloFiltros?: string;
  /** Nombre base del archivo descargado (sin extensión .pdf) */
  nombreArchivo: string;
  /** Definición de las columnas a imprimir */
  columnas: ColumnaPdf<T>[];
  /** Arreglo de datos actualmente filtrados en pantalla */
  datos: T[];
  /** Orientación del documento ('landscape' por defecto para evitar cortes de texto) */
  orientacion?: 'portrait' | 'landscape';
  /** Tamaño de papel: Carta ('letter') u Oficio ('legal') */
  formato?: 'letter' | 'legal';
}

export type FontKey = 'F1' | 'F2' | 'F3'; // F1: Helvetica, F2: Helvetica-Bold, F3: Helvetica-Oblique
export type RGB = [number, number, number]; // Valores 0..255

/**
 * Mapa de caracteres Unicode frecuentes fuera de ISO-8859-1 hacia su byte en WinAnsiEncoding (CP1252).
 */
const WIN_ANSI_MAP: Record<number, number> = {
  0x20ac: 0x80, // €
  0x201a: 0x82, // ‚
  0x0192: 0x83, // ƒ
  0x201e: 0x84, // „
  0x2026: 0x85, // …
  0x2020: 0x86, // †
  0x2021: 0x87, // ‡
  0x02c6: 0x88, // ˆ
  0x2030: 0x89, // ‰
  0x0160: 0x8a, // Š
  0x2039: 0x8b, // ‹
  0x0152: 0x8c, // Œ
  0x017d: 0x8e, // Ž
  0x2018: 0x91, // ‘
  0x2019: 0x92, // ’
  0x201c: 0x93, // “
  0x201d: 0x94, // ”
  0x2022: 0x95, // •
  0x2013: 0x96, // –
  0x2014: 0x97, // —
  0x02dc: 0x98, // ˜
  0x2122: 0x99, // ™
  0x0161: 0x9a, // š
  0x203a: 0x9b, // ›
  0x0153: 0x9c, // œ
  0x017e: 0x9e, // ž
  0x0178: 0x9f, // Ÿ
};

/**
 * Convierte cualquier cadena UTF-16 a una cadena literal segura de PDF (WinAnsi / Latin-1 de 1 byte por carácter)
 * escapando paréntesis y barras invertidas.
 */
export function escapePdfText(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    let byte = code;
    if (code > 0xff) {
      byte = WIN_ANSI_MAP[code] ?? 0x3f; // '?' si está fuera de WinAnsi
    }
    if (byte === 0x5c || byte === 0x28 || byte === 0x29) {
      out += '\\' + String.fromCharCode(byte);
    } else if (byte < 0x20 || byte === 0x7f) {
      out += ' ';
    } else {
      out += String.fromCharCode(byte);
    }
  }
  return out;
}

/**
 * Estima el ancho en puntos (pt) de una cadena en Helvetica.
 */
function measureTextWidth(text: string, fontSize: number, bold = false): number {
  const avgFactor = bold ? 0.55 : 0.52;
  let width = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if ('ilI.,:;!| '.includes(ch)) width += 0.28;
    else if ('mwMW@%'.includes(ch)) width += 0.78;
    else if (ch >= 'A' && ch <= 'Z') width += 0.64;
    else width += avgFactor;
  }
  return width * fontSize;
}

/**
 * Divide un texto largo en múltiples líneas para que nunca se corte ni desborde el ancho de su celda.
 */
export function wrapText(text: string, maxWidthPt: number, fontSize: number, bold = false): string[] {
  const clean = text.replace(/\r?\n/g, ' ').trim();
  if (!clean) return [''];
  if (measureTextWidth(clean, fontSize, bold) <= maxWidthPt) {
    return [clean];
  }

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    // Si una sola palabra es más larga que la celda (ej. un correo muy largo), la partimos en fragmentos
    if (measureTextWidth(word, fontSize, bold) > maxWidthPt) {
      if (currentLine) {
        lines.push(currentLine);
        currentLine = '';
      }
      let chunk = '';
      for (const ch of word) {
        if (measureTextWidth(chunk + ch, fontSize, bold) > maxWidthPt && chunk.length > 0) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      if (chunk) currentLine = chunk;
      continue;
    }

    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (measureTextWidth(candidate, fontSize, bold) <= maxWidthPt) {
      currentLine = candidate;
    } else {
      if (currentLine) lines.push(currentLine);
      currentLine = word;
    }
  }

  if (currentLine) lines.push(currentLine);
  return lines.length > 0 ? lines : [''];
}

export function rgbStr([r, g, b]: RGB): string {
  return `${(r / 255).toFixed(3)} ${(g / 255).toFixed(3)} ${(b / 255).toFixed(3)}`;
}

/**
 * Construye el archivo binario PDF 1.4 nativo (sin librerías externas) a partir de una lista de streams de página.
 */
export function construirDocumentoPdfNativo(
  pageStreams: string[],
  pageWidth: number,
  pageHeight: number,
): Uint8Array {
  const objects: string[] = [];
  const addObject = (body: string): number => {
    objects.push(body);
    return objects.length; // IDs 1-based
  };

  // Obj 1: Catalog (se rellena luego)
  const catalogId = addObject('');
  // Obj 2: Pages (se rellena luego)
  const pagesId = addObject('');
  // Obj 3, 4, 5: Fuentes estándar PDF 1.4 con soporte para tildes y eñes (WinAnsiEncoding)
  const fontRegularId = addObject(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  );
  const fontBoldId = addObject(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  );
  const fontItalicId = addObject(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>',
  );

  const pageIds: number[] = [];

  for (const content of pageStreams) {
    const contentId = addObject(
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    );
    const pageId = addObject(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${pageWidth.toFixed(2)} ${pageHeight.toFixed(2)}] ` +
        `/Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R /F3 ${fontItalicId} 0 R >> >> ` +
        `/Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [];

  for (let i = 0; i < objects.length; i++) {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (const offset of offsets) {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}

/**
 * Servicio global reutilizable y 100% libre de dependencias externas para exportar vistas tabulares a PDF.
 * Genera un documento PDF 1.4 real y lo descarga directamente en el navegador sin requerir `npm install`.
 */
export function exportarTablaAPdf<T>({
  titulo,
  subtituloFiltros,
  nombreArchivo,
  columnas,
  datos,
  orientacion = 'landscape',
  formato = 'letter',
}: OpcionesExportacionPdf<T>): Uint8Array {
  // Dimensiones en puntos (1 pt = 1/72 pulgada). Carta: 612x792 pt | Oficio: 612x1008 pt
  const baseWidth = 612;
  const baseHeight = formato === 'legal' ? 1008 : 792;
  const pageWidth = orientacion === 'landscape' ? baseHeight : baseWidth;
  const pageHeight = orientacion === 'landscape' ? baseWidth : baseHeight;

  const marginX = 36; // ~12.7 mm
  const tableWidth = pageWidth - marginX * 2;
  const footerReserve = 44; // Espacio reservado en el borde inferior para el pie de página

  const ahora = new Date();
  const fechaHoraDescarga = ahora.toLocaleString('es-CO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const textoFiltro = subtituloFiltros
    ? `Filtros aplicados: ${subtituloFiltros}`
    : 'Filtros aplicados: Ninguno (Vista actual)';
  const filtroLines = wrapText(textoFiltro, tableWidth, 9, false);
  const headerTopEnd = 80 + 15 + filtroLines.length * 12 + 7;

  const fontSizeHeader = 9;
  const fontSizeBody = 8.5;
  const lineHeight = 11.5;
  const cellPaddingX = 6;
  const cellPaddingY = 5.5;

  // Ancho mínimo necesario por columna para garantizar que ninguna palabra del encabezado desborde
  const minColWidths = columnas.map((col) => {
    if (typeof col.cellWidth === 'number' && col.cellWidth > 0) {
      return col.cellWidth;
    }
    const words = col.header.split(/\s+/);
    const maxWordW = Math.max(...words.map((w) => measureTextWidth(w, fontSizeHeader, true)));
    return Math.max(maxWordW + cellPaddingX * 2 + 2, 34);
  });

  // Cálculo proporcional de anchos de columna según longitud de cabeceras y contenido
  const colWeights = columnas.map((col, idx) => {
    if (typeof col.cellWidth === 'number' && col.cellWidth > 0) {
      return col.cellWidth;
    }
    let maxLen = col.header.length + 2;
    const sampleSize = Math.min(datos.length, 30);
    for (let i = 0; i < sampleSize; i++) {
      const val = col.accessor(datos[i]);
      const str = val === null || val === undefined || val === '' ? 'N/A' : String(val);
      if (str.length > maxLen) maxLen = Math.min(str.length, 38);
    }
    return Math.max(maxLen, idx === 0 ? 12 : 8);
  });

  const totalWeight = colWeights.reduce((acc, w) => acc + w, 0) || 1;
  let colWidths = colWeights.map((w) => (w / totalWeight) * tableWidth);

  // Asegurar que cada columna cumpla con su ancho mínimo para evitar cortes
  let huboAjusteMinimo = false;
  colWidths = colWidths.map((w, idx) => {
    if (w < minColWidths[idx]) {
      huboAjusteMinimo = true;
      return minColWidths[idx];
    }
    return w;
  });

  if (huboAjusteMinimo) {
    const totalAsignado = colWidths.reduce((a, b) => a + b, 0);
    if (totalAsignado > tableWidth) {
      const factorEscala = tableWidth / totalAsignado;
      colWidths = colWidths.map((w) => w * factorEscala);
    }
  }

  // Envoltura de texto de encabezados por celda
  const headerLinesPerCol = columnas.map((col, colIdx) => {
    const maxCellTextWidth = Math.max(16, colWidths[colIdx] - cellPaddingX * 2);
    return wrapText(col.header, maxCellTextWidth, fontSizeHeader, true);
  });
  const maxHeaderLines = Math.max(1, ...headerLinesPerCol.map((l) => l.length));
  const tableHeaderHeight = Math.max(24, maxHeaderLines * 11 + cellPaddingY * 2);

  // Preparar filas con word-wrapping por celda y protección de desborde vertical
  const maxAllowedRowLines = Math.max(
    3,
    Math.floor((pageHeight - headerTopEnd - tableHeaderHeight - footerReserve - cellPaddingY * 2) / lineHeight),
  );

  const preparedRows = datos.map((fila) => {
    const cellLines = columnas.map((col, colIdx) => {
      const raw = col.accessor(fila);
      const text = raw === null || raw === undefined || raw === '' ? 'N/A' : String(raw);
      const maxCellTextWidth = Math.max(16, colWidths[colIdx] - cellPaddingX * 2);
      const lines = wrapText(text, maxCellTextWidth, fontSizeBody, false);
      if (lines.length > maxAllowedRowLines) {
        const truncated = lines.slice(0, maxAllowedRowLines);
        truncated[maxAllowedRowLines - 1] = `${truncated[maxAllowedRowLines - 1]}...`;
        return truncated;
      }
      return lines;
    });
    const maxLines = Math.max(1, ...cellLines.map((l) => l.length));
    const rowHeight = maxLines * lineHeight + cellPaddingY * 2;
    return { cellLines, rowHeight };
  });

  // Paginar filas
  const pagesRows: Array<Array<{ cellLines: string[][]; rowHeight: number; rowIndex: number }>> = [];
  let currentPageRows: Array<{ cellLines: string[][]; rowHeight: number; rowIndex: number }> = [];
  let currentYTop = headerTopEnd + tableHeaderHeight;
  const maxContentYTop = pageHeight - footerReserve;

  if (preparedRows.length === 0) {
    pagesRows.push([]);
  } else {
    preparedRows.forEach((row, idx) => {
      if (currentYTop + row.rowHeight > maxContentYTop && currentPageRows.length > 0) {
        pagesRows.push(currentPageRows);
        currentPageRows = [];
        currentYTop = headerTopEnd + tableHeaderHeight;
      }
      currentPageRows.push({ ...row, rowIndex: idx });
      currentYTop += row.rowHeight;
    });
    if (currentPageRows.length > 0) {
      pagesRows.push(currentPageRows);
    }
  }

  const totalPages = pagesRows.length;

  // Helpers de dibujo sobre comandos de stream PDF
  const makePageStream = (
    rows: Array<{ cellLines: string[][]; rowHeight: number; rowIndex: number }>,
    pageNumber: number,
  ): string => {
    const cmds: string[] = [];

    const fillRect = (x: number, yTop: number, w: number, h: number, color: RGB) => {
      const yPdf = pageHeight - yTop - h;
      cmds.push(`${rgbStr(color)} rg`);
      cmds.push(`${x.toFixed(2)} ${yPdf.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
    };

    const strokeRect = (
      x: number,
      yTop: number,
      w: number,
      h: number,
      color: RGB,
      lineWidth = 0.5,
    ) => {
      const yPdf = pageHeight - yTop - h;
      cmds.push(`${lineWidth.toFixed(2)} w`);
      cmds.push(`${rgbStr(color)} RG`);
      cmds.push(`${x.toFixed(2)} ${yPdf.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S`);
    };

    const drawLine = (
      x1: number,
      yTop1: number,
      x2: number,
      yTop2: number,
      color: RGB,
      lineWidth = 0.6,
    ) => {
      const y1 = pageHeight - yTop1;
      const y2 = pageHeight - yTop2;
      cmds.push(`${lineWidth.toFixed(2)} w`);
      cmds.push(`${rgbStr(color)} RG`);
      cmds.push(`${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
    };

    const drawText = (
      text: string,
      x: number,
      yTopBaseline: number,
      font: FontKey,
      size: number,
      color: RGB,
      align: 'left' | 'center' | 'right' = 'left',
    ) => {
      const isBold = font === 'F2';
      const w = measureTextWidth(text, size, isBold);
      let finalX = x;
      if (align === 'center') finalX = x - w / 2;
      else if (align === 'right') finalX = x - w;

      const yPdf = pageHeight - yTopBaseline;
      cmds.push('BT');
      cmds.push(`/${font} ${size.toFixed(2)} Tf`);
      cmds.push(`${rgbStr(color)} rg`);
      cmds.push(`${finalX.toFixed(2)} ${yPdf.toFixed(2)} Td`);
      cmds.push(`(${escapePdfText(text)}) Tj`);
      cmds.push('ET');
    };

    // ================= 1. CABECERA FORMAL CORPORATIVA =================
    // Franja superior Azul Profundo LavaCarTI (#0B3D91)
    fillRect(0, 0, pageWidth, 10, [11, 61, 145]);

    // Insignia / Logotipo corporativo (#1565C0)
    fillRect(marginX, 22, 30, 30, [21, 101, 192]);
    drawText('LC', marginX + 15, 41, 'F2', 13, [255, 255, 255], 'center');

    // Nombre de la plataforma y subtítulo institucional
    drawText('LavaCarTI', marginX + 38, 35, 'F2', 15, [13, 27, 42], 'left');
    drawText(
      'PANEL DE ADMINISTRACIÓN Y SUPERVISIÓN',
      marginX + 38,
      48,
      'F1',
      8.5,
      [91, 107, 127],
      'left',
    );

    // Fecha y hora exacta de descarga + total de registros filtrados
    drawText(
      `Fecha de descarga: ${fechaHoraDescarga}`,
      pageWidth - marginX,
      34,
      'F1',
      8.5,
      [91, 107, 127],
      'right',
    );
    drawText(
      `Registros exportados: ${datos.length}`,
      pageWidth - marginX,
      47,
      'F2',
      8.5,
      [21, 101, 192],
      'right',
    );

    // Línea divisoria
    drawLine(marginX, 60, pageWidth - marginX, 60, [214, 228, 245], 0.8);

    // Título dinámico de la vista
    drawText(titulo, marginX, 80, 'F2', 13.5, [11, 61, 145], 'left');

    // Resumen de filtros aplicados en pantalla (multilínea segura)
    filtroLines.forEach((fLine, fIdx) => {
      drawText(fLine, marginX, 95 + fIdx * 12, 'F3', 9, [91, 107, 127], 'left');
    });

    // ================= 2. ENCABEZADO DE LA TABLA =================
    let colX = marginX;
    fillRect(marginX, headerTopEnd, tableWidth, tableHeaderHeight, [11, 61, 145]);

    columnas.forEach((col, colIdx) => {
      const w = colWidths[colIdx];
      const align = col.align || 'left';
      const lines = headerLinesPerCol[colIdx];

      lines.forEach((lineText, lineIdx) => {
        const textY = headerTopEnd + cellPaddingY + 8 + lineIdx * 11;
        const textX =
          align === 'right'
            ? colX + w - cellPaddingX
            : align === 'center'
              ? colX + w / 2
              : colX + cellPaddingX;

        drawText(
          lineText,
          textX,
          textY,
          'F2',
          fontSizeHeader,
          [255, 255, 255],
          align,
        );
      });
      colX += w;
    });

    // ================= 3. CUERPO DE LA TABLA =================
    let rowY = headerTopEnd + tableHeaderHeight;

    rows.forEach((row) => {
      // Fondo alternado tipo cebra (#F3F8FE en filas impares)
      const bg: RGB = row.rowIndex % 2 === 1 ? [243, 248, 254] : [255, 255, 255];
      fillRect(marginX, rowY, tableWidth, row.rowHeight, bg);

      let cellX = marginX;
      columnas.forEach((col, colIdx) => {
        const w = colWidths[colIdx];
        const align = col.align || 'left';
        strokeRect(cellX, rowY, w, row.rowHeight, [226, 232, 240], 0.4);

        const lines = row.cellLines[colIdx];
        lines.forEach((lineText, lineIdx) => {
          const baselineY = rowY + cellPaddingY + 8 + lineIdx * lineHeight;
          const textX =
            align === 'right'
              ? cellX + w - cellPaddingX
              : align === 'center'
                ? cellX + w / 2
                : cellX + cellPaddingX;

          drawText(lineText, textX, baselineY, 'F1', fontSizeBody, [13, 27, 42], align);
        });

        cellX += w;
      });

      rowY += row.rowHeight;
    });

    // ================= 4. PIE DE PÁGINA ("Página 1 de X") =================
    const footerLineY = pageHeight - 30;
    drawLine(marginX, footerLineY, pageWidth - marginX, footerLineY, [226, 232, 240], 0.6);

    drawText(
      'LavaCarTI — Documento generado automáticamente desde el Panel de Administración',
      marginX,
      pageHeight - 17,
      'F1',
      8,
      [138, 153, 173],
      'left',
    );

    drawText(
      `Página ${pageNumber} de ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 17,
      'F2',
      8.5,
      [91, 107, 127],
      'right',
    );

    return cmds.join('\n');
  };

  const pageStreams = pagesRows.map((rows, idx) => makePageStream(rows, idx + 1));
  const pdfBytes = construirDocumentoPdfNativo(pageStreams, pageWidth, pageHeight);

  // Descarga directa en navegador si existe `document` y `URL.createObjectURL`
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const año = ahora.getFullYear();
    const mes = String(ahora.getMonth() + 1).padStart(2, '0');
    const dia = String(ahora.getDate()).padStart(2, '0');
    const fechaArchivo = `${año}-${mes}-${dia}`;
    const link = document.createElement('a');
    link.href = url;
    link.download = `${nombreArchivo}_${fechaArchivo}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return pdfBytes;
}
