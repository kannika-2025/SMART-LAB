import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { QuizDocumentRecord, QuizQuestion, QuizQuestionMedia } from '../src/types/index.ts';
import { insertQuizDocumentRecord } from './db.ts';
import {
  type DocxAiExtractionResponse,
  parseQuestionsDeterministicFallback,
  saveUploadedQuizImageFile,
} from './docxQuizExtractor.ts';
import { cropDecodedPngNormalized, decodePng, type DecodedPng } from './pngCropper.ts';

const execFileAsync = promisify(execFile);

interface RenderedPdfPage {
  pageNumber: number; // 1-based
  filePath: string;
  buffer: Buffer;
  base64: string;
  decoded: DecodedPng;
  text: string;
}

async function renderPdfPagesAndText(pdfBuffer: Buffer): Promise<{
  pages: RenderedPdfPage[];
  fullText: string;
  warnings: string[];
}> {
  if (pdfBuffer.length < 5 || !pdfBuffer.subarray(0, 5).toString('ascii').startsWith('%PDF-')) {
    throw new Error('Invalid PDF file. Please upload a valid .pdf document.');
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smartlab-pdf-'));
  const pdfPath = path.join(tmpDir, 'input.pdf');
  const txtPath = path.join(tmpDir, 'extracted.txt');
  const pagePattern = path.join(tmpDir, 'page-%03d.png');
  const warnings: string[] = [];

  try {
    fs.writeFileSync(pdfPath, pdfBuffer);

    // Render pages to 180 DPI 24-bit RGB PNG via Ghostscript safely (no shell interpolation)
    await execFileAsync(
      'gs',
      [
        '-dSAFER',
        '-dBATCH',
        '-dNOPAUSE',
        '-dQUIET',
        '-sDEVICE=png16m',
        '-r180',
        '-dLastPage=20',
        '-o',
        pagePattern,
        pdfPath,
      ],
      { timeout: 60000, maxBuffer: 8 * 1024 * 1024 }
    );

    // Extract text layer in parallel / sequentially for deterministic fallback + grounding
    let fullText = '';
    try {
      await execFileAsync(
        'gs',
        [
          '-dSAFER',
          '-dBATCH',
          '-dNOPAUSE',
          '-dQUIET',
          '-sDEVICE=txtwrite',
          '-dLastPage=20',
          '-o',
          txtPath,
          pdfPath,
        ],
        { timeout: 30000, maxBuffer: 8 * 1024 * 1024 }
      );
      if (fs.existsSync(txtPath)) {
        fullText = fs.readFileSync(txtPath, 'utf8');
      }
    } catch {
      warnings.push('PDF embedded text layer was sparse or scanned; using visual page analysis.');
    }

    const pageFiles = fs
      .readdirSync(tmpDir)
      .filter((f) => /^page-\d+\.png$/i.test(f))
      .sort();

    if (pageFiles.length === 0) {
      throw new Error('Could not render any pages from the uploaded PDF document.');
    }
    if (pageFiles.length >= 20) {
      warnings.push('Only the first 20 pages of the PDF were processed.');
    }

    const pageTexts = fullText.split('\f');
    const pages: RenderedPdfPage[] = [];
    for (let i = 0; i < pageFiles.length; i++) {
      const fPath = path.join(tmpDir, pageFiles[i]);
      const buf = fs.readFileSync(fPath);
      const decoded = decodePng(buf);
      pages.push({
        pageNumber: i + 1,
        filePath: fPath,
        buffer: buf,
        base64: buf.toString('base64'),
        decoded,
        text: (pageTexts[i] || '').trim(),
      });
    }

    return { pages, fullText: fullText.trim(), warnings };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore temp cleanup failure
    }
  }
}

async function generatePdfExtractionWithRetry(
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

function pdfContainsEmbeddedImagesOrDrawings(pdfBuffer: Buffer): boolean {
  const sample = pdfBuffer.toString('latin1', 0, Math.min(pdfBuffer.length, 400000));
  return /\/Subtype\s*\/Image\b|\/XObject\b|\b(?:re|m|l|c)\b[\s\S]{0,120}\b(?:S|f|B|Do)\b/.test(sample);
}

export async function extractQuestionsFromPdfWithAi(params: {
  buffer: Buffer;
  fileName: string;
  uploadedBy: string;
  defaultMarksPerQuestion?: number;
}): Promise<DocxAiExtractionResponse> {
  const sha256 = crypto.createHash('sha256').update(params.buffer).digest('hex');
  const docId = `qdoc-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  const defaultMarks = Math.max(0.5, Number(params.defaultMarksPerQuestion || 1));

  const rendered = await renderPdfPagesAndText(params.buffer);
  const warnings = [...rendered.warnings];
  const baseTs = Date.now();
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();

  let detectedTitle: string | undefined;
  const extractedQuestions: QuizQuestion[] = [];
  const unassignedMedia: QuizQuestionMedia[] = [];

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
            `Extract ALL multiple-choice questions and ALL diagrams/graphs/binary trees/general trees/flowcharts/figures from the following PDF pages in EXACT original order.\n` +
            `For every question that includes a diagram, tree, graph, flowchart, or figure, return its tight bounding box coordinates on its page using normalized 0..1000 coordinates (ymin, xmin, ymax, xmax).\n` +
            (rendered.fullText
              ? `\nExtracted PDF text for exact wording reference:\n--- PDF TEXT START ---\n${rendered.fullText.slice(0, 18000)}\n--- PDF TEXT END ---\n`
              : ''),
        },
      ];

      for (const page of rendered.pages.slice(0, 14)) {
        parts.push({ text: `PDF Page ${page.pageNumber} (${page.decoded.width}x${page.decoded.height})` });
        parts.push({
          inlineData: {
            mimeType: 'image/png',
            data: page.base64,
          },
        });
      }

      const extractionConfig = {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          `You are an academic exam parser extracting structured MCQ questions and visual diagram bounding boxes from PDF pages.\n` +
          `STRICT RULES:\n` +
          `1. Preserve EVERY question in exact original order without paraphrasing.\n` +
          `2. Preserve 4+ answer options per question cleanly (strip leading "A)", "(B)", "1." labels).\n` +
          `3. Extract codeSnippet and mathExpression when present.\n` +
          `4. Whenever a question has an associated graph, binary tree, general tree, flowchart, circuit, table diagram, or image, include an entry in question.diagrams with 1-based pageNumber and normalized [0..1000] bounding box (ymin, xmin, ymax, xmax) tightly framing the diagram (without clipping node labels or axis titles). NEVER substitute a diagram with a text description.\n` +
          `5. Extract correctOptionIndex (0-based) and explanation ONLY when clearly marked in the PDF. If missing or ambiguous, set correctOptionIndex = -1, needsReview = true, and explain why in reviewReasons.\n` +
          `6. Do NOT invent quiz duration.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedTitle: { type: Type.STRING },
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
                  correctOptionIndex: { type: Type.INTEGER },
                  marks: { type: Type.NUMBER },
                  explanation: { type: Type.STRING },
                  diagrams: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        pageNumber: { type: Type.INTEGER },
                        ymin: { type: Type.NUMBER },
                        xmin: { type: Type.NUMBER },
                        ymax: { type: Type.NUMBER },
                        xmax: { type: Type.NUMBER },
                        caption: { type: Type.STRING },
                      },
                      required: ['pageNumber', 'ymin', 'xmin', 'ymax', 'xmax'],
                    },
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

      let response;
      try {
        response = await generatePdfExtractionWithRetry(
          ai,
          {
            model: 'gemini-4-hydrogen',
            contents: { parts },
            config: extractionConfig,
          },
          0
        );
      } catch (primaryErr: unknown) {
        const msg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429')) {
          const { thinkingConfig: _tc, ...liteConfig } = extractionConfig;
          response = await generatePdfExtractionWithRetry(
            ai,
            {
              model: 'gemini-3.5-flash-lite',
              contents: { parts },
              config: liteConfig,
            },
            2
          );
        } else {
          throw primaryErr;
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
          diagrams?: Array<{
            pageNumber?: number;
            ymin?: number;
            xmin?: number;
            ymax?: number;
            xmax?: number;
            caption?: string;
          }>;
          needsReview?: boolean;
          reviewReasons?: string[];
        }>;
      };

      detectedTitle = parsedAi.detectedTitle?.trim() || undefined;
      const pageMap = new Map(rendered.pages.map((p) => [p.pageNumber, p]));
      const pagesWithCroppedDiagrams = new Set<number>();
      const rawQuestions = Array.isArray(parsedAi.questions) ? parsedAi.questions : [];

      for (let idx = 0; idx < rawQuestions.length; idx++) {
        const q = rawQuestions[idx];
        const qText = String(q.questionText || '').trim();
        if (!qText) continue;

        const opts = Array.isArray(q.options)
          ? q.options.map((o) => String(o || '').trim()).filter(Boolean)
          : [];
        while (opts.length < 4) opts.push('');

        const reasons = Array.isArray(q.reviewReasons)
          ? q.reviewReasons.map((r) => String(r || '').trim()).filter(Boolean)
          : [];

        const attachedMedia: QuizQuestionMedia[] = [];
        for (let dIdx = 0; dIdx < (q.diagrams || []).length; dIdx++) {
          const d = q.diagrams![dIdx];
          const pgNum = Number(d.pageNumber || 1);
          const pageObj = pageMap.get(pgNum);
          if (!pageObj) {
            reasons.push(`Referenced PDF diagram on missing page ${pgNum}.`);
            warnings.push(`Question ${idx + 1}: Diagram on PDF page ${pgNum} could not be located.`);
            continue;
          }

          const cropped = cropDecodedPngNormalized(pageObj.decoded, {
            ymin: Number(d.ymin ?? 0),
            xmin: Number(d.xmin ?? 0),
            ymax: Number(d.ymax ?? 1000),
            xmax: Number(d.xmax ?? 1000),
          });

          if (!cropped || !cropped.hasVisibleInk) {
            // Fall back to preserving the full rendered PDF page so the diagram is never lost
            const fullSaved = saveUploadedQuizImageFile({
              buffer: pageObj.buffer,
              originalFileName: `${path.parse(params.fileName).name}-p${pgNum}-q${idx + 1}.png`,
              mimeType: 'image/png',
              sourceType: 'pdf_embedded',
              caption: d.caption?.trim() || `PDF Page ${pgNum} Diagram (Full Page Reference)`,
              createdBy: params.uploadedBy,
            });
            fullSaved.width = pageObj.decoded.width;
            fullSaved.height = pageObj.decoded.height;
            attachedMedia.push(fullSaved);
            pagesWithCroppedDiagrams.add(pgNum);
            reasons.push(`Diagram crop on PDF page ${pgNum} was uncertain; attached full page image for verification.`);
            warnings.push(`Question ${idx + 1}: Diagram bounding box was uncertain — preserved full PDF page ${pgNum} image.`);
          } else {
            const saved = saveUploadedQuizImageFile({
              buffer: cropped.buffer,
              originalFileName: `${path.parse(params.fileName).name}-p${pgNum}-q${idx + 1}-d${dIdx + 1}.png`,
              mimeType: 'image/png',
              sourceType: 'pdf_embedded',
              caption: d.caption?.trim() || `Diagram (PDF Page ${pgNum})`,
              createdBy: params.uploadedBy,
            });
            saved.width = cropped.width;
            saved.height = cropped.height;
            attachedMedia.push(saved);
            pagesWithCroppedDiagrams.add(pgNum);
          }
        }

        let correctIdx =
          typeof q.correctOptionIndex === 'number' && Number.isInteger(q.correctOptionIndex)
            ? q.correctOptionIndex
            : -1;
        if (opts.filter(Boolean).length < 2) {
          reasons.push('Fewer than 2 options detected; verify options before publishing.');
        }
        if (correctIdx < 0 || correctIdx >= opts.length || !opts[correctIdx]) {
          correctIdx = -1;
          if (!reasons.some((r) => r.toLowerCase().includes('answer'))) {
            reasons.push('Correct answer was not confirmed in the PDF; please select the right option.');
          }
        }

        const needsReview = Boolean(q.needsReview) || reasons.length > 0 || correctIdx < 0;
        if (needsReview) {
          warnings.push(`Question ${extractedQuestions.length + 1}: ${reasons[0] || 'Flagged for faculty review.'}`);
        }

        extractedQuestions.push({
          id: `q-pdf-${baseTs}-${extractedQuestions.length + 1}-${crypto.randomBytes(2).toString('hex')}`,
          questionText: qText,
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
          questionOrder: extractedQuestions.length,
          isActive: true,
          needsReview,
          reviewReasons: reasons,
        });
      }

      // If PDF pages have visual diagrams/drawings mentioned in text or PDF XObjects not attached yet, preserve page render in unassignedMedia
      const hasVisualContent = pdfContainsEmbeddedImagesOrDrawings(params.buffer);
      if (hasVisualContent) {
        for (const pg of rendered.pages) {
          if (!pagesWithCroppedDiagrams.has(pg.pageNumber) && /tree|graph|diagram|figure|flowchart|shown|below/i.test(pg.text)) {
            const pageMedia = saveUploadedQuizImageFile({
              buffer: pg.buffer,
              originalFileName: `${path.parse(params.fileName).name}-page-${pg.pageNumber}.png`,
              mimeType: 'image/png',
              sourceType: 'pdf_embedded',
              caption: `PDF Page ${pg.pageNumber} Visual Reference`,
              createdBy: params.uploadedBy,
            });
            pageMedia.width = pg.decoded.width;
            pageMedia.height = pg.decoded.height;
            unassignedMedia.push(pageMedia);
          }
        }
      }
    } catch (aiErr: unknown) {
      warnings.push(
        `AI PDF parser fallback triggered (${aiErr instanceof Error ? aiErr.message : 'unavailable'}). Preserved PDF page diagram renders and extracted structured text.`
      );
    }
  } else {
    warnings.push(
      'GEMINI_API_KEY is not configured; used structural PDF text & rendered-page diagram extractor. Verify answers and diagram attachments in Teacher Preview before publishing.'
    );
  }

  // Deterministic fallback when Gemini API key is absent or AI returned 0 questions
  if (extractedQuestions.length === 0) {
    const fallbackParsed = parseQuestionsDeterministicFallback({
      rawText: rendered.fullText,
      defaultMarks,
      idPrefix: 'q-pdf',
    });

    const pageImages: QuizQuestionMedia[] = rendered.pages.map((pg) => {
      const saved = saveUploadedQuizImageFile({
        buffer: pg.buffer,
        originalFileName: `${path.parse(params.fileName).name}-page-${pg.pageNumber}.png`,
        mimeType: 'image/png',
        sourceType: 'pdf_embedded',
        caption: `PDF Page ${pg.pageNumber} Diagram / Render`,
        createdBy: params.uploadedBy,
      });
      saved.width = pg.decoded.width;
      saved.height = pg.decoded.height;
      return saved;
    });

    const hasDiagramsInPdf = pdfContainsEmbeddedImagesOrDrawings(params.buffer);
    if (fallbackParsed.length > 0) {
      // Attach matching page image whenever question mentions diagram/tree/graph/figure/above/below or PDF has 1 page with visual content
      const usedPages = new Set<number>();
      for (const q of fallbackParsed) {
        const mentionsVisual =
          /\b(tree|graph|diagram|figure|flowchart|image|above|below|shown|traverse|traversal|bst|binary)\b/i.test(
            q.questionText
          );
        if (mentionsVisual || (hasDiagramsInPdf && rendered.pages.length === 1)) {
          // Find page containing snippet of question text
          const snippet = q.questionText.slice(0, 36).toLowerCase();
          let matchIdx = rendered.pages.findIndex((pg) => pg.text.toLowerCase().includes(snippet));
          if (matchIdx < 0) matchIdx = 0;
          if (pageImages[matchIdx]) {
            q.media = [...(q.media || []), pageImages[matchIdx]];
            usedPages.add(matchIdx);
          }
        }
        extractedQuestions.push(q);
      }
      if (hasDiagramsInPdf) {
        pageImages.forEach((img, idx) => {
          if (!usedPages.has(idx)) unassignedMedia.push(img);
        });
      }
    } else if (pageImages.length > 0) {
      // Scanned PDF with no embedded text layer -> create a placeholder question carrying the rendered page so nothing is discarded
      unassignedMedia.push(...pageImages);
      extractedQuestions.push({
        id: `q-pdf-${baseTs}-1-${crypto.randomBytes(2).toString('hex')}`,
        questionText: `Review question from ${params.fileName} (page 1 rendered diagram attached)`,
        media: [pageImages[0]],
        options: ['Option A', 'Option B', 'Option C', 'Option D'],
        correctOptionIndex: -1,
        marks: defaultMarks,
        questionOrder: 0,
        isActive: true,
        needsReview: true,
        reviewReasons: [
          'PDF contained scanned/image-only content without selectable text; please type the question/options and confirm the diagram.',
        ],
      });
      warnings.push('PDF appears to contain scanned images without selectable text; rendered page preserved as diagram for teacher review.');
    }
  }

  if (extractedQuestions.length === 0 && unassignedMedia.length === 0) {
    throw new Error('No readable questions or diagrams could be extracted from the uploaded PDF.');
  }

  if (unassignedMedia.length > 0) {
    warnings.push(
      `${unassignedMedia.length} extracted PDF page/diagram render(s) preserved in the Extracted Media Tray — attach or verify before publishing.`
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

  return {
    documentId: docRecord.id,
    fileName: docRecord.fileName,
    document: docRecord,
    detectedTitle,
    totalExtracted: extractedQuestions.length,
    flaggedForReviewCount: extractedQuestions.filter((q) => q.needsReview).length,
    questions: extractedQuestions,
    unassignedMedia,
    warnings,
  };
}
