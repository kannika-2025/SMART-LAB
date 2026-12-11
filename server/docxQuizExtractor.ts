import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { QuizDocumentRecord, QuizQuestion, QuizQuestionMedia } from '../src/types/index.ts';
import { insertQuizDocumentRecord, insertQuizMediaRecord } from './db.ts';

export const QUIZ_MEDIA_DIR = path.resolve(process.cwd(), 'quiz_uploads');

export function ensureQuizMediaDir(): void {
  if (!fs.existsSync(QUIZ_MEDIA_DIR)) {
    fs.mkdirSync(QUIZ_MEDIA_DIR, { recursive: true });
  }
}

export function sanitizeSvgMarkup(rawSvg: string): string {
  return rawSvg
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');
}

const EXT_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};

const MIME_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
};

export function saveUploadedQuizImageFile(params: {
  buffer: Buffer;
  originalFileName: string;
  mimeType: string;
  sourceType: 'docx_embedded' | 'pdf_embedded' | 'uploaded_image';
  caption?: string;
  createdBy?: string;
}): QuizQuestionMedia {
  ensureQuizMediaDir();
  const normalizedMime = params.mimeType.toLowerCase().trim();
  const rawExt = path.extname(params.originalFileName || '').replace('.', '').toLowerCase();
  const ext = MIME_EXT[normalizedMime] || (EXT_MIME[rawExt] ? rawExt : '');
  if (!ext || !EXT_MIME[ext]) {
    throw new Error(`Unsupported image format (${params.mimeType || rawExt}). Supported: PNG, JPG, JPEG, SVG, WebP.`);
  }

  let dataToWrite = params.buffer;
  if (ext === 'svg') {
    const cleaned = sanitizeSvgMarkup(params.buffer.toString('utf8'));
    dataToWrite = Buffer.from(cleaned, 'utf8');
  }

  const mediaId = `qm-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const safeFileName = `${mediaId}.${ext}`;
  const resolved = path.resolve(QUIZ_MEDIA_DIR, safeFileName);
  if (!resolved.startsWith(QUIZ_MEDIA_DIR + path.sep)) {
    throw new Error('Invalid media output path.');
  }

  fs.writeFileSync(resolved, dataToWrite);

  const media: QuizQuestionMedia = {
    id: mediaId,
    sourceType: params.sourceType,
    mimeType: EXT_MIME[ext],
    url: `/api/quiz-media/${safeFileName}`,
    fileName: params.originalFileName || safeFileName,
    caption: params.caption,
  };

  insertQuizMediaRecord({
    ...media,
    createdBy: params.createdBy,
    createdAt: new Date().toISOString(),
  });

  return media;
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Converts Word OOXML OMML (<m:oMath> / <m:oMathPara>) into readable math notation
 * so fractions, exponents, subscripts, radicals, sums, and symbols are preserved.
 */
function convertOmmlToReadableMath(ommlXml: string): string {
  let xml = ommlXml;

  // Handle fractions <m:f><m:num>...</m:num><m:den>...</m:den></m:f>
  xml = xml.replace(
    /<m:f\b[^>]*>[\s\S]*?<m:num>([\s\S]*?)<\/m:num>[\s\S]*?<m:den>([\s\S]*?)<\/m:den>[\s\S]*?<\/m:f>/g,
    (_, num, den) => `(${convertOmmlToReadableMath(num)}) / (${convertOmmlToReadableMath(den)})`
  );
  // Handle superscripts <m:sSup><m:e>...</m:e><m:sup>...</m:sup></m:sSup>
  xml = xml.replace(
    /<m:sSup\b[^>]*>[\s\S]*?<m:e>([\s\S]*?)<\/m:e>[\s\S]*?<m:sup>([\s\S]*?)<\/m:sup>[\s\S]*?<\/m:sSup>/g,
    (_, base, sup) => `${convertOmmlToReadableMath(base)}^(${convertOmmlToReadableMath(sup)})`
  );
  // Handle subscripts <m:sSub><m:e>...</m:e><m:sub>...</m:sub></m:sSub>
  xml = xml.replace(
    /<m:sSub\b[^>]*>[\s\S]*?<m:e>([\s\S]*?)<\/m:e>[\s\S]*?<m:sub>([\s\S]*?)<\/m:sub>[\s\S]*?<\/m:sSub>/g,
    (_, base, sub) => `${convertOmmlToReadableMath(base)}_${convertOmmlToReadableMath(sub)}`
  );
  // Handle radicals <m:rad><m:deg>...</m:deg><m:e>...</m:e></m:rad>
  xml = xml.replace(
    /<m:rad\b[^>]*>[\s\S]*?<m:e>([\s\S]*?)<\/m:e>[\s\S]*?<\/m:rad>/g,
    (_, inner) => `sqrt(${convertOmmlToReadableMath(inner)})`
  );

  // Extract remaining <m:t> or <w:t> text tokens
  const stripped = xml
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return decodeXmlEntities(stripped);
}

interface ExtractedDocxImageMeta {
  markerId: string;
  rId: string;
  media: QuizQuestionMedia;
  inlineBase64?: string;
  supportsGeminiVision: boolean;
}

/**
 * Parses .docx OOXML structure in strict document order, saving embedded images
 * cleanly and emitting inline [[DIAGRAM_IMAGE: img_k ...]] placeholders and OMML math.
 */
async function extractStructuredDocxContent(params: {
  buffer: Buffer;
  fileName: string;
  uploadedBy: string;
}): Promise<{
  orderedTextWithMarkers: string;
  images: ExtractedDocxImageMeta[];
  warnings: string[];
}> {
  const { buffer, uploadedBy } = params;
  if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new Error('Invalid Word (.docx) file. Please upload a valid .docx document.');
  }

  const zip = await JSZip.loadAsync(buffer);
  const docXmlFile = zip.file('word/document.xml');
  if (!docXmlFile) {
    throw new Error('Could not read word/document.xml from uploaded .docx file.');
  }
  const docXml = await docXmlFile.async('string');

  const relsXmlFile = zip.file('word/_rels/document.xml.rels');
  const relsXml = relsXmlFile ? await relsXmlFile.async('string') : '';

  // Map rId -> normalized target zip path (handles /word/media/..., media/..., ../media/...)
  const rIdToZipPath = new Map<string, string>();
  const relRegex = /<Relationship\b[^>]*>/g;
  let relMatch: RegExpExecArray | null;
  while ((relMatch = relRegex.exec(relsXml)) !== null) {
    const tag = relMatch[0];
    const idM = tag.match(/\bId="([^"]+)"/);
    const targetM = tag.match(/\bTarget="([^"]+)"/);
    if (idM && targetM) {
      const rawTarget = targetM[1].trim().replace(/\\/g, '/');
      let normalized: string;
      if (rawTarget.startsWith('/')) {
        normalized = path.posix.normalize(rawTarget.replace(/^\/+/, ''));
      } else {
        normalized = path.posix.normalize(path.posix.join('word', rawTarget));
      }
      rIdToZipPath.set(idM[1], normalized);
    }
  }

  const warnings: string[] = [];
  const images: ExtractedDocxImageMeta[] = [];
  const savedByRId = new Map<string, ExtractedDocxImageMeta>();
  const savedZipPaths = new Set<string>();
  let imageCounter = 0;

  const persistZipEntryImage = async (
    zipTarget: string,
    rIdKey: string
  ): Promise<ExtractedDocxImageMeta | null> => {
    if (savedByRId.has(rIdKey)) return savedByRId.get(rIdKey)!;
    const cleanPath = path.posix.normalize(zipTarget.replace(/^\/+/, ''));
    const fileEntry = zip.file(cleanPath);
    if (!fileEntry) return null;

    const rawExt = path.extname(cleanPath).replace('.', '').toLowerCase();
    const mime = EXT_MIME[rawExt];
    if (!mime) {
      warnings.push(
        `Embedded media "${path.basename(cleanPath)}" uses unsupported format (.${rawExt || 'unknown'}). Please convert WMF/EMF/TIFF diagrams to PNG/JPG/SVG or attach them in the Diagram Editor.`
      );
      return null;
    }

    const imgBuf = await fileEntry.async('nodebuffer');
    const savedMedia = saveUploadedQuizImageFile({
      buffer: imgBuf,
      originalFileName: path.basename(cleanPath),
      mimeType: mime,
      sourceType: 'docx_embedded',
      createdBy: uploadedBy,
    });

    imageCounter++;
    const markerId = `img_${imageCounter}`;
    const supportsGeminiVision =
      imgBuf.length >= 150 &&
      (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp' || mime === 'image/gif');

    const meta: ExtractedDocxImageMeta = {
      markerId,
      rId: rIdKey,
      media: savedMedia,
      inlineBase64: supportsGeminiVision ? imgBuf.toString('base64') : undefined,
      supportsGeminiVision,
    };
    images.push(meta);
    savedByRId.set(rIdKey, meta);
    savedZipPaths.add(cleanPath);
    return meta;
  };

  const persistRIdImage = async (rId: string): Promise<ExtractedDocxImageMeta | null> => {
    if (savedByRId.has(rId)) return savedByRId.get(rId)!;
    const zipTarget = rIdToZipPath.get(rId);
    if (!zipTarget) return null;
    return persistZipEntryImage(zipTarget, rId);
  };

  // Strip <mc:Fallback>...</mc:Fallback> inside <mc:AlternateContent> so modern SVG/PNG Choice isn't duplicated
  const cleanedDocXml = docXml.replace(/<mc:Fallback\b[\s\S]*?<\/mc:Fallback>/g, '');

  // Walk paragraphs (<w:p>) in strict document order (including paragraphs inside tables)
  const paragraphBlocks = cleanedDocXml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || [];
  const outputLines: string[] = [];

  for (const pXml of paragraphBlocks) {
    let lineBuf = '';

    // Tokenize sequentially across math blocks, images (r:embed, r:link, r:id, o:relid), breaks, tabs, and runs
    const tokenRe =
      /<m:oMathPara\b[\s\S]*?<\/m:oMathPara>|<m:oMath\b[\s\S]*?<\/m:oMath>|<a:blip\b[^>]*?\b(?:r:embed|r:link)="([^"]+)"[^>]*\/?>|<v:imagedata\b[^>]*?\b(?:r:id|o:relid)="([^"]+)"[^>]*\/?>|<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/?>|<w:br\b[^>]*\/?>/g;

    let tok: RegExpExecArray | null;
    while ((tok = tokenRe.exec(pXml)) !== null) {
      const full = tok[0];
      if (full.startsWith('<m:oMath')) {
        const readableMath = convertOmmlToReadableMath(full);
        if (readableMath) {
          lineBuf += ` [MATH: ${readableMath}] `;
        }
      } else if (tok[1] || tok[2]) {
        const rId = tok[1] || tok[2];
        const imgMeta = await persistRIdImage(rId);
        if (imgMeta) {
          lineBuf += ` [[DIAGRAM_IMAGE: ${imgMeta.markerId} | file=${imgMeta.media.fileName} | mime=${imgMeta.media.mimeType}]] `;
        }
      } else if (tok[3] !== undefined) {
        lineBuf += decodeXmlEntities(tok[3]);
      } else if (full.startsWith('<w:tab')) {
        lineBuf += '    ';
      } else if (full.startsWith('<w:br')) {
        lineBuf += '\n';
      }
    }

    const cleanedLine = lineBuf.replace(/[ \t]+\n/g, '\n').trim();
    if (cleanedLine) {
      outputLines.push(cleanedLine);
    }
  }

  // Ensure any remaining media inside word/media/* not directly referenced in document.xml is preserved (never silently dropped)
  const allMediaFiles = Object.keys(zip.files)
    .filter((f) => /^word\/media\/[^/]+$/i.test(f) && !zip.files[f].dir)
    .sort();
  for (const mediaPath of allMediaFiles) {
    if (!savedZipPaths.has(mediaPath)) {
      const recovered = await persistZipEntryImage(mediaPath, `media:${mediaPath}`);
      if (recovered) {
        outputLines.push(
          `[[DIAGRAM_IMAGE: ${recovered.markerId} | file=${recovered.media.fileName} | mime=${recovered.media.mimeType}]]`
        );
      }
    }
  }

  // Fallback raw text via mammoth if OOXML paragraphs came out unexpectedly sparse
  let orderedTextWithMarkers = outputLines.join('\n');
  if (orderedTextWithMarkers.trim().length < 20) {
    const rawRes = await mammoth.extractRawText({ buffer });
    if (rawRes.value?.trim()) {
      orderedTextWithMarkers = `${rawRes.value.trim()}\n${orderedTextWithMarkers}`.trim();
    }
  }

  return {
    orderedTextWithMarkers,
    images,
    warnings,
  };
}

export interface DocxAiExtractionResponse {
  documentId: string;
  fileName: string;
  document: QuizDocumentRecord;
  detectedTitle?: string;
  totalExtracted: number;
  flaggedForReviewCount: number;
  questions: QuizQuestion[];
  unassignedMedia: QuizQuestionMedia[];
  warnings: string[];
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI['models']['generateContent']>[0],
  maxAttempts = 2
) {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('429') || msg.includes('503') || msg.includes('RESOURCE_EXHAUSTED');
      if (!isTransient || attempt === maxAttempts) break;
      await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

/**
 * Deterministic structured MCQ parser used when Gemini AI is unavailable or returns empty results.
 * Preserves [[DIAGRAM_IMAGE: img_X ...]] markers and [MATH: ...] inline expressions without discarding diagrams.
 */
export function parseQuestionsDeterministicFallback(params: {
  rawText: string;
  imagesByMarkerId?: Map<string, ExtractedDocxImageMeta>;
  defaultMarks?: number;
  idPrefix?: string;
}): QuizQuestion[] {
  const defaultMarks = Math.max(0.5, Number(params.defaultMarks || 1));
  const idPrefix = params.idPrefix || 'q-doc';
  const lines = params.rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  interface DraftQ {
    textLines: string[];
    options: string[];
    correctIdx: number;
    explanation?: string;
    mathParts: string[];
    markerIds: string[];
  }

  const drafts: DraftQ[] = [];
  let current: DraftQ | null = null;
  let pendingMarkers: string[] = [];

  const qStartRe = /^(?:Q(?:uestion)?\s*\.?\s*)?(\d{1,3})\s*[\.\)\:\-]\s+(.+)$/i;
  const optRe = /^\(?([A-Da-d])\s*[\)\.\:\-]\s+(.+)$/;
  const ansRe = /^(?:Ans(?:wer)?|Correct(?:\s+Answer)?)\s*[:\-]\s*\(?([A-Da-d1-4])\)?(?:\s*[\-\:\.]\s*(.+))?$/i;
  const expRe = /^(?:Explanation|Note)\s*[:\-]\s*(.+)$/i;
  const markerRe = /\[\[DIAGRAM_IMAGE:\s*(img_\d+)\b[^\]]*\]\]/g;
  const mathRe = /\[MATH:\s*([^\]]+)\]/g;

  const extractMarkersAndClean = (line: string): { clean: string; markers: string[]; maths: string[] } => {
    const markers: string[] = [];
    const maths: string[] = [];
    let clean = line.replace(markerRe, (_, id) => {
      markers.push(id);
      return '';
    });
    clean = clean.replace(mathRe, (_, expr) => {
      maths.push(String(expr).trim());
      return String(expr).trim();
    });
    return { clean: clean.replace(/\s+/g, ' ').trim(), markers, maths };
  };

  const pushCurrent = () => {
    if (current && current.textLines.join(' ').trim()) {
      drafts.push(current);
    }
    current = null;
  };

  for (const rawLine of lines) {
    const { clean, markers, maths } = extractMarkersAndClean(rawLine);

    if (!clean) {
      if (markers.length > 0) {
        if (current) {
          current.markerIds.push(...markers);
        } else {
          pendingMarkers.push(...markers);
        }
      }
      continue;
    }

    const qMatch = clean.match(qStartRe);
    if (qMatch) {
      pushCurrent();
      current = {
        textLines: [qMatch[2].trim()],
        options: [],
        correctIdx: -1,
        mathParts: [...maths],
        markerIds: [...pendingMarkers, ...markers],
      };
      pendingMarkers = [];
      continue;
    }

    const optMatch = clean.match(optRe);
    if (optMatch && current) {
      let optText = optMatch[2].trim();
      const isMarkedCorrect = /\*\s*$|\(correct\)|\[correct\]/i.test(optText);
      optText = optText.replace(/\*\s*$|\(correct\)|\[correct\]/gi, '').trim();
      const idx = current.options.length;
      current.options.push(optText);
      if (isMarkedCorrect) current.correctIdx = idx;
      if (markers.length > 0) current.markerIds.push(...markers);
      if (maths.length > 0) current.mathParts.push(...maths);
      continue;
    }

    const ansMatch = clean.match(ansRe);
    if (ansMatch && current) {
      const token = ansMatch[1].toUpperCase();
      const letterIdx = 'ABCD'.indexOf(token);
      if (letterIdx >= 0) {
        current.correctIdx = letterIdx;
      } else if (/^[1-4]$/.test(token)) {
        current.correctIdx = Number(token) - 1;
      }
      if (ansMatch[2]?.trim()) {
        current.explanation = ansMatch[2].trim();
      }
      continue;
    }

    const expMatch = clean.match(expRe);
    if (expMatch && current) {
      current.explanation = expMatch[1].trim();
      continue;
    }

    if (current) {
      if (current.options.length === 0) {
        current.textLines.push(clean);
      } else {
        // Continuation of previous option
        current.options[current.options.length - 1] =
          `${current.options[current.options.length - 1]} ${clean}`.trim();
      }
      if (markers.length > 0) current.markerIds.push(...markers);
      if (maths.length > 0) current.mathParts.push(...maths);
    } else if (markers.length > 0) {
      pendingMarkers.push(...markers);
    }
  }
  pushCurrent();

  // Attach any trailing markers at end of file to the final question if not yet attached
  if (pendingMarkers.length > 0 && drafts.length > 0) {
    drafts[drafts.length - 1].markerIds.push(...pendingMarkers);
  }

  const baseTs = Date.now();
  return drafts.map((d, idx) => {
    const opts = [...d.options];
    while (opts.length < 4) opts.push('');
    const media: QuizQuestionMedia[] = [];
    const seenMediaIds = new Set<string>();
    if (params.imagesByMarkerId) {
      for (const mId of d.markerIds) {
        const meta = params.imagesByMarkerId.get(mId);
        if (meta && !seenMediaIds.has(meta.media.id)) {
          seenMediaIds.add(meta.media.id);
          media.push(meta.media);
        }
      }
    }

    const reasons: string[] = [];
    if (opts.filter(Boolean).length < 2) {
      reasons.push('Fewer than 2 options detected; verify options before publishing.');
    }
    let correctIdx = d.correctIdx;
    if (correctIdx < 0 || correctIdx >= opts.length || !opts[correctIdx]) {
      correctIdx = -1;
      reasons.push('Correct answer was not confirmed in the document; please select the right option.');
    }

    return {
      id: `${idPrefix}-${baseTs}-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`,
      questionText: d.textLines.join(' ').trim(),
      mathExpression: d.mathParts.length > 0 ? d.mathParts.join(' ; ') : undefined,
      media,
      options: opts,
      correctOptionIndex: correctIdx,
      marks: defaultMarks,
      explanation: d.explanation,
      questionOrder: idx,
      isActive: true,
      needsReview: reasons.length > 0,
      reviewReasons: reasons,
    };
  });
}

function attachAdjacentDocxMarkersFallback(
  questions: QuizQuestion[],
  orderedTextWithMarkers: string,
  images: ExtractedDocxImageMeta[],
  usedMarkerIds: Set<string>
): void {
  const unattached = images.filter((im) => !usedMarkerIds.has(im.markerId));
  if (unattached.length === 0 || questions.length === 0) return;

  // Locate each question's character offset in orderedTextWithMarkers using its opening phrase
  const lowerDoc = orderedTextWithMarkers.toLowerCase();
  const qPositions: number[] = questions.map((q) => {
    const cleanSnippet = q.questionText.replace(/\s+/g, ' ').trim().slice(0, 32).toLowerCase();
    const pos = cleanSnippet ? lowerDoc.indexOf(cleanSnippet) : -1;
    return pos;
  });

  for (const imgMeta of unattached) {
    const needle = `[[DIAGRAM_IMAGE: ${imgMeta.markerId}`;
    const markerPos = orderedTextWithMarkers.indexOf(needle);
    if (markerPos < 0) continue;

    // Attach to the nearest preceding question whose position <= markerPos; if before Q1, attach to Q1
    let targetIdx = -1;
    for (let i = 0; i < qPositions.length; i++) {
      if (qPositions[i] >= 0 && qPositions[i] <= markerPos) {
        targetIdx = i;
      }
    }
    if (targetIdx < 0 && qPositions.some((p) => p >= 0)) {
      targetIdx = qPositions.findIndex((p) => p >= 0);
    }
    if (targetIdx < 0 && questions.length === 1) {
      targetIdx = 0;
    }

    if (targetIdx >= 0) {
      const targetQ = questions[targetIdx];
      const existing = targetQ.media || [];
      if (!existing.some((m) => m.id === imgMeta.media.id)) {
        targetQ.media = [...existing, imgMeta.media];
      }
      usedMarkerIds.add(imgMeta.markerId);
    }
  }
}

export async function extractQuestionsFromDocxWithAi(params: {
  buffer: Buffer;
  fileName: string;
  uploadedBy: string;
  defaultMarksPerQuestion?: number;
}): Promise<DocxAiExtractionResponse> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const sha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');
  const docId = `qdoc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const defaultMarks = Math.max(0.5, Number(params.defaultMarksPerQuestion || 1));

  const parsedDocx = await extractStructuredDocxContent({
    buffer: params.buffer,
    fileName: params.fileName,
    uploadedBy: params.uploadedBy,
  });

  if (!parsedDocx.orderedTextWithMarkers.trim() && parsedDocx.images.length === 0) {
    throw new Error('No readable text or images found inside the uploaded Word (.docx) document.');
  }

  const imageByMarkerId = new Map(parsedDocx.images.map((im) => [im.markerId, im]));
  const usedMarkerIds = new Set<string>();
  const baseTs = Date.now();
  const warnings = [...parsedDocx.warnings];
  let detectedTitle: string | undefined;
  let extractedQuestions: QuizQuestion[] = [];

  if (apiKey) {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
        {
          text:
            `Extract all multiple-choice questions from the following Word (.docx) document content in EXACT original order.\n` +
            `Note: Inline embedded images appear as markers like [[DIAGRAM_IMAGE: img_1 | file=...]]. Mathematical expressions converted from Word equations appear inside [MATH: ...].\n\n` +
            `--- DOCUMENT CONTENT START ---\n${parsedDocx.orderedTextWithMarkers}\n--- DOCUMENT CONTENT END ---`,
        },
      ];

      // Attach up to 14 raster images so Gemini can verify visual context (trees, graphs, flowcharts, screenshots)
      const visionImages = parsedDocx.images
        .filter((img) => img.supportsGeminiVision && img.inlineBase64)
        .slice(0, 14);
      for (const img of visionImages) {
        parts.push({
          text: `Image Reference Marker: ${img.markerId} (filename: ${img.media.fileName || img.markerId})`,
        });
        parts.push({
          inlineData: {
            mimeType: img.media.mimeType,
            data: img.inlineBase64!,
          },
        });
      }

      const extractionConfig = {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          `You are an academic exam parser extracting structured quiz questions from a faculty Word (.docx) document.\n` +
          `STRICT RULES:\n` +
          `1. Extract EVERY question in exact original order. Preserve original question wording and option text accurately without paraphrasing.\n` +
          `2. Preserve 4 or more options per question cleanly (strip leading "A)", "(B)", "1." labels from option strings, preserve option order).\n` +
          `3. If a question contains a code block or mathematical expression ([MATH: ...]), extract them into codeSnippet / mathExpression (and keep clean questionText).\n` +
          `4. If a [[DIAGRAM_IMAGE: img_X ...]] marker belongs to a question (before or inside the question), include "img_X" in attachedImageIds for that question. NEVER discard diagrams, trees, graphs, or flowcharts.\n` +
          `5. Extract correctOptionIndex (0-based) and explanation ONLY when explicitly present in the document (e.g., "Answer: B", "*Option", "[Correct]", or trailing Answer Key table/section).\n` +
          `6. ANTI-HALLUCINATION RULE: If the correct answer is NOT clearly specified in the document, set correctOptionIndex = -1, set needsReview = true, and add a clear reason to reviewReasons (e.g., "Correct answer key not present in document"). NEVER guess or invent missing answers or options!\n` +
          `7. If a question has fewer than 2 options, ambiguous diagram placement, or truncated text, set needsReview = true and describe why in reviewReasons.\n` +
          `8. Do NOT recommend or invent quiz duration.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedTitle: { type: Type.STRING, description: 'Optional quiz title if present in the document header.' },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  questionText: { type: Type.STRING },
                  codeSnippet: { type: Type.STRING },
                  mathExpression: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  correctOptionIndex: {
                    type: Type.INTEGER,
                    description: '0-based index of the correct option, or -1 if missing/unclear.',
                  },
                  marks: { type: Type.NUMBER },
                  explanation: { type: Type.STRING },
                  attachedImageIds: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'List of img_k marker IDs associated with this question.',
                  },
                  needsReview: { type: Type.BOOLEAN },
                  reviewReasons: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                },
                required: ['questionText', 'options', 'correctOptionIndex', 'needsReview'],
              },
            },
          },
          required: ['questions'],
        },
      };

      const runExtractionCall = async (callParts: typeof parts) => {
        try {
          return await generateWithRetry(
            ai,
            {
              model: 'gemini-4-hydrogen',
              contents: { parts: callParts },
              config: extractionConfig,
            },
            0
          );
        } catch (primaryErr: unknown) {
          const errMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
          if (errMsg.includes('503') || errMsg.includes('UNAVAILABLE') || errMsg.includes('429')) {
            const { thinkingConfig: _tc, ...liteConfig } = extractionConfig;
            return await generateWithRetry(
              ai,
              {
                model: 'gemini-3.5-flash-lite',
                contents: { parts: callParts },
                config: liteConfig,
              },
              2
            );
          }
          throw primaryErr;
        }
      };

      let response;
      try {
        response = await runExtractionCall(parts);
      } catch (visionErr: unknown) {
        const errMsg = visionErr instanceof Error ? visionErr.message : String(visionErr);
        if (visionImages.length > 0 && (errMsg.includes('image') || errMsg.includes('INVALID_ARGUMENT'))) {
          warnings.push(
            'One or more embedded images could not be inspected visually by AI; embedded diagrams were preserved and matched using document position markers.'
          );
          response = await runExtractionCall([parts[0]]);
        } else {
          throw visionErr;
        }
      }

      const parsedAi = JSON.parse((response.text ?? '{}').trim()) as {
        detectedTitle?: string;
        questions?: Array<{
          questionText?: string;
          codeSnippet?: string;
          mathExpression?: string;
          options?: string[];
          correctOptionIndex?: number;
          marks?: number;
          explanation?: string;
          attachedImageIds?: string[];
          needsReview?: boolean;
          reviewReasons?: string[];
        }>;
      };

      detectedTitle = parsedAi.detectedTitle?.trim() || undefined;
      const rawQuestions = Array.isArray(parsedAi.questions) ? parsedAi.questions : [];
      extractedQuestions = rawQuestions
        .filter((q) => (q.questionText || '').trim().length > 0)
        .map((q, idx) => {
          const opts = Array.isArray(q.options)
            ? q.options.map((o) => String(o || '').trim()).filter(Boolean)
            : [];
          while (opts.length < 4) opts.push('');

          const attachedMedia: QuizQuestionMedia[] = [];
          for (const mId of q.attachedImageIds || []) {
            const cleanMarker = String(mId || '').trim();
            const found = imageByMarkerId.get(cleanMarker);
            if (found) {
              usedMarkerIds.add(cleanMarker);
              attachedMedia.push(found.media);
            }
          }

          const reasons = Array.isArray(q.reviewReasons)
            ? q.reviewReasons.map((r) => String(r || '').trim()).filter(Boolean)
            : [];

          let correctIdx =
            typeof q.correctOptionIndex === 'number' && Number.isInteger(q.correctOptionIndex)
              ? q.correctOptionIndex
              : -1;
          const nonEmptyOptCount = opts.filter(Boolean).length;
          if (nonEmptyOptCount < 2) {
            reasons.push('Fewer than 2 options detected; verify options before publishing.');
          }
          if (correctIdx < 0 || correctIdx >= opts.length || !opts[correctIdx]) {
            correctIdx = -1;
            if (!reasons.some((r) => r.toLowerCase().includes('answer'))) {
              reasons.push('Correct answer was not confirmed in the document; please select the right option.');
            }
          }

          const needsReview = Boolean(q.needsReview) || reasons.length > 0 || correctIdx < 0;
          if (needsReview) {
            warnings.push(`Question ${idx + 1}: ${reasons[0] || 'Flagged for faculty review.'}`);
          }

          return {
            id: `q-docx-${baseTs}-${idx + 1}-${crypto.randomBytes(2).toString('hex')}`,
            questionText: String(q.questionText || '').trim(),
            codeSnippet: q.codeSnippet?.trim() ? q.codeSnippet.trim() : undefined,
            mathExpression: q.mathExpression?.trim() ? q.mathExpression.trim() : undefined,
            media: attachedMedia,
            options: opts,
            correctOptionIndex: correctIdx,
            marks:
              typeof q.marks === 'number' && Number.isFinite(q.marks) && q.marks > 0
                ? q.marks
                : defaultMarks,
            explanation: q.explanation?.trim() ? q.explanation.trim() : undefined,
            questionOrder: idx,
            isActive: true,
            needsReview,
            reviewReasons: reasons,
          };
        });
    } catch (aiErr: unknown) {
      warnings.push(
        `AI Word parser fallback triggered (${aiErr instanceof Error ? aiErr.message : 'unavailable'}). Preserved embedded diagrams and parsed questions structurally.`
      );
    }
  } else {
    warnings.push(
      'GEMINI_API_KEY is not configured; used structural Word (.docx) document parser while preserving all embedded diagrams. Please verify questions and answers before publishing.'
    );
  }

  // Fallback to deterministic parser when AI is unavailable or returned zero questions
  if (extractedQuestions.length === 0) {
    extractedQuestions = parseQuestionsDeterministicFallback({
      rawText: parsedDocx.orderedTextWithMarkers,
      imagesByMarkerId: imageByMarkerId,
      defaultMarks,
      idPrefix: 'q-docx',
    });
    for (const q of extractedQuestions) {
      for (const m of q.media || []) {
        const match = parsedDocx.images.find((im) => im.media.id === m.id);
        if (match) usedMarkerIds.add(match.markerId);
      }
    }
  }

  // Positional fallback: ensure any inline [[DIAGRAM_IMAGE: img_k]] not yet assigned by AI still binds to its adjacent question
  attachAdjacentDocxMarkersFallback(
    extractedQuestions,
    parsedDocx.orderedTextWithMarkers,
    parsedDocx.images,
    usedMarkerIds
  );

  const unassignedMedia = parsedDocx.images
    .filter((im) => !usedMarkerIds.has(im.markerId))
    .map((im) => im.media);

  if (unassignedMedia.length > 0) {
    warnings.push(
      `${unassignedMedia.length} embedded diagram(s)/image(s) from the Word document were preserved in the Extracted Media Tray — verify or attach them to their questions if needed.`
    );
  }

  const docRecord: QuizDocumentRecord = {
    id: docId,
    fileName: params.fileName,
    fileSizeBytes: params.buffer.length,
    sha256,
    extractedCount: extractedQuestions.length,
    uploadedBy: params.uploadedBy,
    uploadedAt: new Date().toISOString(),
  };
  insertQuizDocumentRecord(docRecord);

  const flaggedForReviewCount = extractedQuestions.filter((q) => q.needsReview).length;

  return {
    documentId: docRecord.id,
    fileName: docRecord.fileName,
    document: docRecord,
    detectedTitle,
    totalExtracted: extractedQuestions.length,
    flaggedForReviewCount,
    questions: extractedQuestions,
    unassignedMedia,
    warnings,
  };
}
