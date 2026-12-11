import React, { useId, useState } from 'react';
import { DiagramEditorData, QuizQuestionMedia } from '../../types';
import { ZoomIn, ZoomOut, RotateCcw, X, Pencil, Trash2, Sigma } from 'lucide-react';

interface DiagramSvgProps {
  data: DiagramEditorData;
  className?: string;
}

export const DiagramSvgView: React.FC<DiagramSvgProps> = ({ data, className = '' }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const markerId = `arrow-${uid}`;
  const width = data.width || 680;
  const height = data.height || 360;
  const nodeMap = new Map(data.nodes.map((n) => [n.id, n]));

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid meet"
      className={className || 'w-full h-auto max-h-[340px] bg-white rounded-lg'}
      role="img"
      aria-label={data.title || `${data.kind} diagram`}
    >
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#334155" />
        </marker>
      </defs>

      {data.title && (
        <text
          x={width / 2}
          y={22}
          textAnchor="middle"
          fontSize="13"
          fontWeight="700"
          fill="#0f172a"
        >
          {data.title}
        </text>
      )}

      {/* Edges */}
      {data.edges.map((edge) => {
        const from = nodeMap.get(edge.from);
        const to = nodeMap.get(edge.to);
        if (!from || !to) return null;

        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const dist = Math.hypot(dx, dy) || 1;
        const offsetFrom = from.shape === 'rect' || from.shape === 'rounded' ? 28 : 22;
        const offsetTo = to.shape === 'rect' || to.shape === 'rounded' ? 30 : 24;
        const startX = dist > offsetFrom + offsetTo ? from.x + (dx / dist) * offsetFrom : from.x;
        const startY = dist > offsetFrom + offsetTo ? from.y + (dy / dist) * offsetFrom : from.y;
        const endX = dist > offsetFrom + offsetTo ? to.x - (dx / dist) * offsetTo : to.x;
        const endY = dist > offsetFrom + offsetTo ? to.y - (dy / dist) * offsetTo : to.y;
        const midX = (startX + endX) / 2;
        const midY = (startY + endY) / 2;

        return (
          <g key={edge.id}>
            <line
              x1={startX}
              y1={startY}
              x2={endX}
              y2={endY}
              stroke="#334155"
              strokeWidth="2"
              markerEnd={edge.directed !== false ? `url(#${markerId})` : undefined}
            />
            {edge.label && (
              <g transform={`translate(${midX}, ${midY})`}>
                <rect
                  x={-Math.max(14, edge.label.length * 4 + 8)}
                  y={-10}
                  width={Math.max(28, edge.label.length * 8 + 16)}
                  height={20}
                  rx={4}
                  fill="#ffffff"
                  stroke="#cbd5e1"
                  strokeWidth="1"
                />
                <text
                  x={0}
                  y={4}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="700"
                  fill="#1e293b"
                >
                  {edge.label}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Nodes */}
      {data.nodes.map((node) => {
        const fill = node.fill || '#eff6ff';
        const stroke = '#2563eb';
        const shape = node.shape || 'circle';
        const label = node.label || '';
        const boxW = Math.max(64, label.length * 8 + 24);
        const boxH = 38;

        return (
          <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
            {shape === 'circle' && (
              <circle r={22} fill={fill} stroke={stroke} strokeWidth="2.2" />
            )}
            {shape === 'rect' && (
              <rect
                x={-boxW / 2}
                y={-boxH / 2}
                width={boxW}
                height={boxH}
                fill={fill}
                stroke={stroke}
                strokeWidth="2"
              />
            )}
            {shape === 'rounded' && (
              <rect
                x={-boxW / 2}
                y={-boxH / 2}
                width={boxW}
                height={boxH}
                rx={12}
                fill={fill}
                stroke={stroke}
                strokeWidth="2"
              />
            )}
            {shape === 'diamond' && (
              <polygon
                points={`0,-28 ${Math.max(46, boxW / 2 + 12)},0 0,28 ${-Math.max(46, boxW / 2 + 12)},0`}
                fill={fill}
                stroke={stroke}
                strokeWidth="2"
              />
            )}
            <text
              x={0}
              y={4}
              textAnchor="middle"
              fontSize="12"
              fontWeight="700"
              fill="#0f172a"
            >
              {label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

interface QuestionMediaRendererProps {
  mathExpression?: string;
  media?: QuizQuestionMedia[];
  compact?: boolean;
  allowZoom?: boolean;
  onEditDiagram?: (item: QuizQuestionMedia) => void;
  onRemoveMedia?: (mediaId: string) => void;
}

export const QuestionMediaRenderer: React.FC<QuestionMediaRendererProps> = ({
  mathExpression,
  media = [],
  compact = false,
  allowZoom = true,
  onEditDiagram,
  onRemoveMedia,
}) => {
  const [zoomItem, setZoomItem] = useState<QuizQuestionMedia | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(1);
  const [failedMediaIds, setFailedMediaIds] = useState<Record<string, boolean>>({});

  if (!mathExpression?.trim() && (!media || media.length === 0)) {
    return null;
  }

  return (
    <div className="space-y-3">
      {mathExpression?.trim() && (
        <div className="px-3.5 py-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200 flex items-start gap-2.5">
          <Sigma className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
          <div className="font-mono text-xs sm:text-sm text-indigo-950 whitespace-pre-wrap break-words">
            {mathExpression}
          </div>
        </div>
      )}

      {media.length > 0 && (
        <div
          className={`grid gap-3 ${
            media.length > 1 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {media.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2"
            >
              <div className="relative flex items-center justify-center bg-white rounded-lg border border-slate-200 p-2 overflow-hidden">
                {item.diagramData ? (
                  <DiagramSvgView
                    data={item.diagramData}
                    className={
                      compact
                        ? 'w-full h-auto max-h-40 object-contain'
                        : 'w-full h-auto max-h-[340px] object-contain'
                    }
                  />
                ) : failedMediaIds[item.id] ? (
                  <div className="py-6 px-4 text-center text-xs text-amber-800 bg-amber-50 rounded-lg border border-amber-200 w-full">
                    Diagram image could not be loaded ({item.fileName || item.url}). Re-upload or replace diagram.
                  </div>
                ) : (
                  <img
                    src={item.url}
                    alt={item.caption || item.fileName || 'Question diagram'}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedMediaIds((prev) => ({ ...prev, [item.id]: true }))
                    }
                    className={
                      compact
                        ? 'max-h-40 w-auto max-w-full object-contain'
                        : 'max-h-[360px] w-auto max-w-full object-contain'
                    }
                  />
                )}

                <div className="absolute top-2 right-2 flex items-center gap-1">
                  {allowZoom && (
                    <button
                      type="button"
                      onClick={() => {
                        setZoomScale(1);
                        setZoomItem(item);
                      }}
                      className="p-1.5 rounded-lg bg-white/95 hover:bg-blue-50 border border-slate-200 text-slate-700 shadow-xs cursor-pointer"
                      title="Zoom diagram"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {onEditDiagram && item.diagramData && (
                    <button
                      type="button"
                      onClick={() => onEditDiagram(item)}
                      className="p-1.5 rounded-lg bg-white/95 hover:bg-blue-50 border border-slate-200 text-blue-700 shadow-xs cursor-pointer"
                      title="Edit diagram"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                  {onRemoveMedia && (
                    <button
                      type="button"
                      onClick={() => onRemoveMedia(item.id)}
                      className="p-1.5 rounded-lg bg-white/95 hover:bg-rose-50 border border-slate-200 text-rose-600 shadow-xs cursor-pointer"
                      title="Remove attachment"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {(item.caption || item.sourceType) && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600 px-1">
                  <span className="truncate font-medium">
                    {item.caption || item.fileName || 'Attached Diagram / Image'}
                  </span>
                  <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700 shrink-0">
                    {item.sourceType === 'diagram_editor'
                      ? item.diagramData?.kind.replace('_', ' ') || 'Diagram'
                      : item.sourceType === 'pdf_embedded'
                      ? 'PDF Diagram'
                      : item.sourceType === 'docx_embedded'
                      ? 'Word Diagram'
                      : item.sourceType === 'external_url'
                      ? 'External URL'
                      : 'Uploaded'}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Diagram Lightbox Zoom Modal */}
      {zoomItem && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-slate-900 truncate">
                {zoomItem.caption || zoomItem.fileName || 'Diagram Preview'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoomScale((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
                  className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  title="Zoom out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="px-2 font-mono text-xs font-semibold text-slate-700">
                  {Math.round(zoomScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoomScale((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
                  className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  title="Zoom in"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomScale(1)}
                  className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  title="Reset zoom"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomItem(null)}
                  className="p-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 ml-2"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 overflow-auto flex items-center justify-center bg-slate-100 min-h-[380px]">
              <div
                style={{ transform: `scale(${zoomScale})`, transformOrigin: 'center center' }}
                className="transition-transform duration-150 bg-white p-3 rounded-xl shadow-md"
              >
                {zoomItem.diagramData ? (
                  <DiagramSvgView
                    data={zoomItem.diagramData}
                    className="w-[680px] max-w-full h-auto"
                  />
                ) : (
                  <img
                    src={zoomItem.url}
                    alt={zoomItem.caption || 'Zoomed diagram'}
                    referrerPolicy="no-referrer"
                    className="max-h-[70vh] w-auto object-contain"
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
