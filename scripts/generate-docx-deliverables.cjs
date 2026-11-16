const fs = require('fs');
const path = require('path');
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  AlignmentType,
  HeadingLevel,
  ShadingType,
  Header,
  Footer,
  PageNumber,
  convertInchesToTwip
} = require('docx');

// Colors
const COLOR_PRIMARY = '1E3A8A'; // Deep Navy
const COLOR_SECONDARY = '2563EB'; // Royal Blue
const COLOR_TEXT = '1F2937'; // Slate 800
const COLOR_MUTED = '64748B'; // Slate 500
const COLOR_BG_LIGHT = 'F8FAFC'; // Slate 50
const COLOR_BORDER = 'CBD5E1'; // Slate 300
const COLOR_PENDING = 'B91C1C'; // Red 700

// Subtle Table Border config
const TABLE_BORDER = {
  style: BorderStyle.SINGLE,
  size: 4,
  color: COLOR_BORDER,
};

const BORDERS_CONFIG = {
  top: TABLE_BORDER,
  bottom: TABLE_BORDER,
  left: TABLE_BORDER,
  right: TABLE_BORDER,
};

function parseInlineRuns(text, baseStyle = {}) {
  if (!text) return [];

  const runs = [];
  // Tokenize regex for **bold**, *italic*, `code`, [link](url), and [PENDIENTE ...]
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[PENDIENTE[^\]]*\]|\[[^\]]+\]\([^)]+\))/g;

  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    // Text before match
    if (match.index > lastIndex) {
      const plain = text.substring(lastIndex, match.index);
      runs.push(new TextRun({
        text: plain,
        font: 'Arial',
        size: baseStyle.size || 22, // 11pt
        color: baseStyle.color || COLOR_TEXT,
        bold: baseStyle.bold || false,
        italics: baseStyle.italics || false,
      }));
    }

    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push(new TextRun({
        text: token.slice(2, -2),
        font: 'Arial',
        size: baseStyle.size || 22,
        color: baseStyle.color || COLOR_TEXT,
        bold: true,
        italics: baseStyle.italics || false,
      }));
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push(new TextRun({
        text: token.slice(1, -1),
        font: 'Arial',
        size: baseStyle.size || 22,
        color: baseStyle.color || COLOR_TEXT,
        bold: baseStyle.bold || false,
        italics: true,
      }));
    } else if (token.startsWith('`') && token.endsWith('`')) {
      runs.push(new TextRun({
        text: token.slice(1, -1),
        font: 'Consolas',
        size: 19, // 9.5pt
        color: '0F172A',
        shading: { type: ShadingType.CLEAR, fill: 'F1F5F9' },
      }));
    } else if (token.startsWith('[PENDIENTE')) {
      runs.push(new TextRun({
        text: token,
        font: 'Arial',
        size: baseStyle.size || 22,
        color: COLOR_PENDING,
        bold: true,
        highlight: 'yellow',
      }));
    } else if (token.startsWith('[') && token.includes('](')) {
      const label = token.substring(1, token.indexOf(']('));
      runs.push(new TextRun({
        text: label,
        font: 'Arial',
        size: baseStyle.size || 22,
        color: COLOR_SECONDARY,
        underline: {},
      }));
    }

    lastIndex = regex.lastIndex;
  }

  // Trailing text
  if (lastIndex < text.length) {
    runs.push(new TextRun({
      text: text.substring(lastIndex),
      font: 'Arial',
      size: baseStyle.size || 22,
      color: baseStyle.color || COLOR_TEXT,
      bold: baseStyle.bold || false,
      italics: baseStyle.italics || false,
    }));
  }

  return runs;
}

function convertMarkdownToDocxChildren(mdContent) {
  const lines = mdContent.split(/\r?\n/);
  const children = [];

  let i = 0;
  while (i < lines.length) {
    const rawLine = lines[i];
    const line = rawLine.trim();

    // Empty line
    if (!line) {
      i++;
      continue;
    }

    // Horizontal Rule
    if (line === '---' || line === '***' || line === '___') {
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 120 },
          border: {
            bottom: { color: COLOR_BORDER, size: 6, style: BorderStyle.SINGLE },
          },
        })
      );
      i++;
      continue;
    }

    // Code block (fenced)
    if (line.startsWith('```')) {
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // consume closing ```

      for (const cLine of codeLines) {
        children.push(
          new Paragraph({
            spacing: { before: 20, after: 20 },
            shading: { type: ShadingType.CLEAR, fill: COLOR_BG_LIGHT },
            children: [
              new TextRun({
                text: cLine || ' ',
                font: 'Consolas',
                size: 18, // 9pt
                color: '334155',
              }),
            ],
          })
        );
      }
      continue;
    }

    // Markdown Table
    if (line.startsWith('|') && line.endsWith('|')) {
      const tableLines = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }

      if (tableLines.length >= 2) {
        const headerRowRaw = tableLines[0];
        const dataRowsRaw = tableLines.slice(2); // Skip separator row at index 1

        const headerCells = headerRowRaw
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim());

        const numCols = headerCells.length;
        const colWidthPercent = Math.floor(100 / Math.max(numCols, 1));

        const tableRows = [];

        // Header Row
        tableRows.push(
          new TableRow({
            tableHeader: true,
            children: headerCells.map(
              (hText) =>
                new TableCell({
                  shading: { type: ShadingType.CLEAR, fill: COLOR_PRIMARY },
                  borders: BORDERS_CONFIG,
                  margins: { top: 140, bottom: 140, left: 160, right: 160 },
                  width: { size: colWidthPercent, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.LEFT,
                      children: parseInlineRuns(hText, { bold: true, color: 'FFFFFF', size: 21 }),
                    }),
                  ],
                })
            ),
          })
        );

        // Data Rows
        dataRowsRaw.forEach((rowRaw, rIdx) => {
          const cells = rowRaw
            .split('|')
            .slice(1, -1)
            .map((c) => c.trim());

          const rowBg = rIdx % 2 === 0 ? 'FFFFFF' : COLOR_BG_LIGHT;

          tableRows.push(
            new TableRow({
              children: headerCells.map((_, colIdx) => {
                const cellText = cells[colIdx] || '';
                return new TableCell({
                  shading: { type: ShadingType.CLEAR, fill: rowBg },
                  borders: BORDERS_CONFIG,
                  margins: { top: 120, bottom: 120, left: 140, right: 140 },
                  width: { size: colWidthPercent, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.LEFT,
                      children: parseInlineRuns(cellText, { size: 20 }), // 10pt
                    }),
                  ],
                });
              }),
            })
          );
        });

        children.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: tableRows,
          })
        );

        children.push(new Paragraph({ spacing: { after: 120 } }));
      }
      continue;
    }

    // Headings
    if (line.startsWith('# ')) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.TITLE,
          spacing: { before: 240, after: 120 },
          children: [
            new TextRun({
              text: line.substring(2).trim(),
              font: 'Arial',
              size: 44, // 22pt
              bold: true,
              color: COLOR_PRIMARY,
            }),
          ],
        })
      );
      i++;
      continue;
    }

    if (line.startsWith('## ')) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 280, after: 100 },
          children: [
            new TextRun({
              text: line.substring(3).trim(),
              font: 'Arial',
              size: 32, // 16pt
              bold: true,
              color: COLOR_PRIMARY,
            }),
          ],
        })
      );
      i++;
      continue;
    }

    if (line.startsWith('### ')) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 200, after: 80 },
          children: [
            new TextRun({
              text: line.substring(4).trim(),
              font: 'Arial',
              size: 26, // 13pt
              bold: true,
              color: COLOR_SECONDARY,
            }),
          ],
        })
      );
      i++;
      continue;
    }

    if (line.startsWith('#### ')) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 160, after: 60 },
          children: [
            new TextRun({
              text: line.substring(5).trim(),
              font: 'Arial',
              size: 22, // 11pt
              bold: true,
              color: '374151',
            }),
          ],
        })
      );
      i++;
      continue;
    }

    // Blockquote / Alert
    if (line.startsWith('>')) {
      const quoteText = line.replace(/^>\s*/, '').replace(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i, '');
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 100 },
          shading: { type: ShadingType.CLEAR, fill: 'EFF6FF' },
          border: {
            left: { color: COLOR_SECONDARY, size: 24, style: BorderStyle.SINGLE },
          },
          indent: { left: 240, right: 120 },
          children: parseInlineRuns(quoteText, { italics: true, size: 21, color: '1E293B' }),
        })
      );
      i++;
      continue;
    }

    // Unordered List (- item or * item)
    if (/^[-*]\s+/.test(line)) {
      const itemText = line.replace(/^[-*]\s+/, '');
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { before: 40, after: 40 },
          children: parseInlineRuns(itemText),
        })
      );
      i++;
      continue;
    }

    // Numbered List (1. item)
    if (/^\d+\.\s+/.test(line)) {
      const numMatch = line.match(/^(\d+\.)\s+(.*)$/);
      if (numMatch) {
        children.push(
          new Paragraph({
            spacing: { before: 40, after: 40 },
            indent: { left: 360 },
            children: [
              new TextRun({ text: numMatch[1] + ' ', bold: true, color: COLOR_PRIMARY }),
              ...parseInlineRuns(numMatch[2]),
            ],
          })
        );
        i++;
        continue;
      }
    }

    // Regular Paragraph
    children.push(
      new Paragraph({
        spacing: { before: 60, after: 80, line: 276 }, // 1.15 line spacing
        children: parseInlineRuns(line),
      })
    );
    i++;
  }

  return children;
}

async function convertFile(srcMdPath, dstDocxPath, docTitle) {
  console.log(`Convirtiendo: ${srcMdPath} -> ${dstDocxPath}`);
  const mdContent = fs.readFileSync(srcMdPath, 'utf-8');
  const children = convertMarkdownToDocxChildren(mdContent);

  const doc = new Document({
    creator: 'Equipo 5 — Universidad de Caldas',
    title: docTitle,
    description: 'Documentación oficial de cierre — LavaCarTi / Credilondon',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: convertInchesToTwip(1),
              bottom: convertInchesToTwip(1),
              left: convertInchesToTwip(1),
              right: convertInchesToTwip(1),
            },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `LavaCarTi | ${docTitle}`,
                    font: 'Arial',
                    size: 16, // 8pt
                    color: COLOR_MUTED,
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: 'Universidad de Caldas · Credilondon · Equipo 5  |  Pág. ',
                    font: 'Arial',
                    size: 16,
                    color: COLOR_MUTED,
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    font: 'Arial',
                    size: 16,
                    color: COLOR_MUTED,
                  }),
                  new TextRun({
                    text: ' de ',
                    font: 'Arial',
                    size: 16,
                    color: COLOR_MUTED,
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    font: 'Arial',
                    size: 16,
                    color: COLOR_MUTED,
                  }),
                ],
              }),
            ],
          }),
        },
        children: children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(doc);
  const dir = path.dirname(dstDocxPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(dstDocxPath, buffer);
  console.log(`Generado exitosamente: ${dstDocxPath} (${(buffer.length / 1024).toFixed(1)} KB)`);
}

async function main() {
  const rootDir = process.cwd();

  const deliverables = [
    {
      src: path.join(rootDir, 'docs', '05-bitacora-verificacion', 'bitacora-verificacion.md'),
      dstLocal: path.join(rootDir, 'docs', '05-bitacora-verificacion', 'bitacora-verificacion.docx'),
      title: '3.3 Bitácora de Verificación de Artefactos de IA',
    },
    {
      src: path.join(rootDir, 'docs', '06-validacion-empresa', 'informe-validacion.md'),
      dstLocal: path.join(rootDir, 'docs', '06-validacion-empresa', 'informe-validacion.docx'),
      title: '3.4 Informe de Validación con Empresa Aliada',
    },
    {
      src: path.join(rootDir, 'docs', '10-documentacion-tecnica-mvp', 'documentacion-tecnica-mvp.md'),
      dstLocal: path.join(rootDir, 'docs', '10-documentacion-tecnica-mvp', 'documentacion-tecnica-mvp.docx'),
      title: '3.5 Documentación Técnica del MVP',
    },
    {
      src: path.join(rootDir, 'docs', '07-gobernanza-etica', 'informe-gobernanza-etica.md'),
      dstLocal: path.join(rootDir, 'docs', '07-gobernanza-etica', 'informe-gobernanza-etica.docx'),
      title: '3.6 Informe de Gobernanza Ética de IA',
    },
    {
      src: path.join(rootDir, 'docs', '08-business-case', 'business-case.md'),
      dstLocal: path.join(rootDir, 'docs', '08-business-case', 'business-case.docx'),
      title: '3.7 Business Case y Hoja de Ruta de Escalamiento',
    },
    {
      src: path.join(rootDir, 'docs', '11-portafolio-demo', 'portafolio-demo-empresarial.md'),
      dstLocal: path.join(rootDir, 'docs', '11-portafolio-demo', 'portafolio-demo-empresarial.docx'),
      title: '3.8 Portafolio y Demo Empresarial',
    },
  ];

  for (const item of deliverables) {
    if (!fs.existsSync(item.src)) {
      console.warn(`Archivo no encontrado: ${item.src}`);
      continue;
    }
    await convertFile(item.src, item.dstLocal, item.title);
  }

  console.log('\n--- TODOS LOS DOCUMENTOS WORD (.DOCX) HAN SIDO GENERADOS CON ÉXITO ---');
}

main().catch((err) => {
  console.error('Error generando documentos Word:', err);
  process.exit(1);
});
