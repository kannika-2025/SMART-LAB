import React, { useMemo, useRef, useState } from 'react';
import {
  DiagramEdge,
  DiagramEditorData,
  DiagramNode,
  DiagramTemplateKind,
  QuizQuestionMedia,
} from '../../types';
import { apiRequest } from '../../services/apiClient';
import { DiagramSvgView } from '../shared/QuestionMediaRenderer';
import {
  X,
  Upload,
  Link as LinkIcon,
  Shapes,
  Plus,
  Move,
  ArrowUpRight,
  Trash2,
  CheckCircle2,
  Eye,
  AlertTriangle,
} from 'lucide-react';

interface DiagramImageEditorModalProps {
  initialMedia?: QuizQuestionMedia | null;
  onClose: () => void;
  onAttach: (media: QuizQuestionMedia) => void;
}

const PRESET_DIAGRAMS: Record<DiagramTemplateKind, () => DiagramEditorData> = {
  binary_tree: () => ({
    kind: 'binary_tree',
    title: 'Binary Search Tree',
    width: 680,
    height: 360,
    nodes: [
      { id: 'n1', label: '50', x: 340, y: 68, shape: 'circle', fill: '#dbeafe' },
      { id: 'n2', label: '30', x: 190, y: 165, shape: 'circle', fill: '#eff6ff' },
      { id: 'n3', label: '70', x: 490, y: 165, shape: 'circle', fill: '#eff6ff' },
      { id: 'n4', label: '20', x: 110, y: 270, shape: 'circle', fill: '#f8fafc' },
      { id: 'n5', label: '40', x: 270, y: 270, shape: 'circle', fill: '#f8fafc' },
      { id: 'n6', label: '60', x: 410, y: 270, shape: 'circle', fill: '#f8fafc' },
      { id: 'n7', label: '80', x: 570, y: 270, shape: 'circle', fill: '#f8fafc' },
    ],
    edges: [
      { id: 'e1', from: 'n1', to: 'n2', directed: true },
      { id: 'e2', from: 'n1', to: 'n3', directed: true },
      { id: 'e3', from: 'n2', to: 'n4', directed: true },
      { id: 'e4', from: 'n2', to: 'n5', directed: true },
      { id: 'e5', from: 'n3', to: 'n6', directed: true },
      { id: 'e6', from: 'n3', to: 'n7', directed: true },
    ],
  }),
  general_tree: () => ({
    kind: 'general_tree',
    title: 'General Tree Structure',
    width: 680,
    height: 360,
    nodes: [
      { id: 'n1', label: 'Root (A)', x: 340, y: 68, shape: 'rounded', fill: '#dbeafe' },
      { id: 'n2', label: 'B', x: 160, y: 175, shape: 'circle', fill: '#eff6ff' },
      { id: 'n3', label: 'C', x: 340, y: 175, shape: 'circle', fill: '#eff6ff' },
      { id: 'n4', label: 'D', x: 520, y: 175, shape: 'circle', fill: '#eff6ff' },
      { id: 'n5', label: 'E', x: 110, y: 280, shape: 'circle', fill: '#f8fafc' },
      { id: 'n6', label: 'F', x: 210, y: 280, shape: 'circle', fill: '#f8fafc' },
      { id: 'n7', label: 'G', x: 520, y: 280, shape: 'circle', fill: '#f8fafc' },
    ],
    edges: [
      { id: 'e1', from: 'n1', to: 'n2', directed: true },
      { id: 'e2', from: 'n1', to: 'n3', directed: true },
      { id: 'e3', from: 'n1', to: 'n4', directed: true },
      { id: 'e4', from: 'n2', to: 'n5', directed: true },
      { id: 'e5', from: 'n2', to: 'n6', directed: true },
      { id: 'e6', from: 'n4', to: 'n7', directed: true },
    ],
  }),
  graph: () => ({
    kind: 'graph',
    title: 'Weighted Graph (V, E)',
    width: 680,
    height: 360,
    nodes: [
      { id: 'n1', label: 'A', x: 170, y: 110, shape: 'circle', fill: '#dbeafe' },
      { id: 'n2', label: 'B', x: 470, y: 100, shape: 'circle', fill: '#eff6ff' },
      { id: 'n3', label: 'C', x: 170, y: 265, shape: 'circle', fill: '#eff6ff' },
      { id: 'n4', label: 'D', x: 480, y: 265, shape: 'circle', fill: '#eff6ff' },
      { id: 'n5', label: 'E', x: 325, y: 185, shape: 'circle', fill: '#fef3c7' },
    ],
    edges: [
      { id: 'e1', from: 'n1', to: 'n2', label: '4', directed: false },
      { id: 'e2', from: 'n1', to: 'n3', label: '2', directed: false },
      { id: 'e3', from: 'n1', to: 'n5', label: '7', directed: false },
      { id: 'e4', from: 'n2', to: 'n5', label: '1', directed: false },
      { id: 'e5', from: 'n3', to: 'n5', label: '3', directed: false },
      { id: 'e6', from: 'n2', to: 'n4', label: '5', directed: false },
      { id: 'e7', from: 'n3', to: 'n4', label: '8', directed: false },
    ],
  }),
  flowchart: () => ({
    kind: 'flowchart',
    title: 'Algorithm Flowchart',
    width: 680,
    height: 360,
    nodes: [
      { id: 'n1', label: 'Start', x: 340, y: 55, shape: 'rounded', fill: '#dcfce7' },
      { id: 'n2', label: 'Read n', x: 340, y: 125, shape: 'rect', fill: '#eff6ff' },
      { id: 'n3', label: 'n % 2 == 0 ?', x: 340, y: 210, shape: 'diamond', fill: '#fef3c7' },
      { id: 'n4', label: 'Print Even', x: 165, y: 295, shape: 'rect', fill: '#dbeafe' },
      { id: 'n5', label: 'Print Odd', x: 515, y: 295, shape: 'rect', fill: '#fee2e2' },
    ],
    edges: [
      { id: 'e1', from: 'n1', to: 'n2', directed: true },
      { id: 'e2', from: 'n2', to: 'n3', directed: true },
      { id: 'e3', from: 'n3', to: 'n4', label: 'Yes', directed: true },
      { id: 'e4', from: 'n3', to: 'n5', label: 'No', directed: true },
    ],
  }),
  linked_list: () => ({
    kind: 'linked_list',
    title: 'Singly Linked List',
    width: 680,
    height: 360,
    nodes: [
      { id: 'n1', label: 'HEAD', x: 95, y: 115, shape: 'rounded', fill: '#fef3c7' },
      { id: 'n2', label: '10 | next', x: 225, y: 195, shape: 'rect', fill: '#dbeafe' },
      { id: 'n3', label: '20 | next', x: 380, y: 195, shape: 'rect', fill: '#eff6ff' },
      { id: 'n4', label: '30 | next', x: 535, y: 195, shape: 'rect', fill: '#eff6ff' },
      { id: 'n5', label: 'NULL', x: 535, y: 290, shape: 'rounded', fill: '#f1f5f9' },
    ],
    edges: [
      { id: 'e1', from: 'n1', to: 'n2', label: 'ptr', directed: true },
      { id: 'e2', from: 'n2', to: 'n3', directed: true },
      { id: 'e3', from: 'n3', to: 'n4', directed: true },
      { id: 'e4', from: 'n4', to: 'n5', directed: true },
    ],
  }),
  stack: () => ({
    kind: 'stack',
    title: 'Stack (LIFO)',
    width: 680,
    height: 360,
    nodes: [
      { id: 'n0', label: 'TOP ->', x: 185, y: 105, shape: 'rounded', fill: '#fef3c7' },
      { id: 'n1', label: '30', x: 350, y: 105, shape: 'rect', fill: '#dbeafe' },
      { id: 'n2', label: '20', x: 350, y: 170, shape: 'rect', fill: '#eff6ff' },
      { id: 'n3', label: '10', x: 350, y: 235, shape: 'rect', fill: '#eff6ff' },
      { id: 'n4', label: '05 (Bottom)', x: 350, y: 300, shape: 'rect', fill: '#f8fafc' },
    ],
    edges: [{ id: 'e1', from: 'n0', to: 'n1', directed: true }],
  }),
  queue: () => ({
    kind: 'queue',
    title: 'Queue (FIFO)',
    width: 680,
    height: 360,
    nodes: [
      { id: 'n0', label: 'Front', x: 130, y: 95, shape: 'rounded', fill: '#dcfce7' },
      { id: 'n1', label: '12', x: 130, y: 195, shape: 'rect', fill: '#dbeafe' },
      { id: 'n2', label: '24', x: 265, y: 195, shape: 'rect', fill: '#eff6ff' },
      { id: 'n3', label: '36', x: 400, y: 195, shape: 'rect', fill: '#eff6ff' },
      { id: 'n4', label: '48', x: 535, y: 195, shape: 'rect', fill: '#dbeafe' },
      { id: 'n5', label: 'Rear', x: 535, y: 95, shape: 'rounded', fill: '#fee2e2' },
    ],
    edges: [
      { id: 'e1', from: 'n0', to: 'n1', directed: true },
      { id: 'e2', from: 'n1', to: 'n2', directed: true },
      { id: 'e3', from: 'n2', to: 'n3', directed: true },
      { id: 'e4', from: 'n3', to: 'n4', directed: true },
      { id: 'e5', from: 'n5', to: 'n4', directed: true },
    ],
  }),
  array: () => ({
    kind: 'array',
    title: 'Array Representation',
    width: 680,
    height: 360,
    nodes: [
      { id: 'n1', label: 'A[0] = 5', x: 110, y: 180, shape: 'rect', fill: '#dbeafe' },
      { id: 'n2', label: 'A[1] = 12', x: 225, y: 180, shape: 'rect', fill: '#eff6ff' },
      { id: 'n3', label: 'A[2] = 8', x: 340, y: 180, shape: 'rect', fill: '#eff6ff' },
      { id: 'n4', label: 'A[3] = 19', x: 455, y: 180, shape: 'rect', fill: '#eff6ff' },
      { id: 'n5', label: 'A[4] = 3', x: 570, y: 180, shape: 'rect', fill: '#dbeafe' },
    ],
    edges: [],
  }),
  custom: () => ({
    kind: 'custom',
    title: 'Custom Diagram',
    width: 680,
    height: 360,
    nodes: [
      { id: 'n1', label: 'Node 1', x: 240, y: 170, shape: 'circle', fill: '#dbeafe' },
      { id: 'n2', label: 'Node 2', x: 440, y: 170, shape: 'circle', fill: '#eff6ff' },
    ],
    edges: [{ id: 'e1', from: 'n1', to: 'n2', directed: true }],
  }),
};

export const DiagramImageEditorModal: React.FC<DiagramImageEditorModalProps> = ({
  initialMedia,
  onClose,
  onAttach,
}) => {
  const [activeTab, setActiveTab] = useState<'diagram' | 'upload' | 'url'>(
    initialMedia?.sourceType === 'uploaded_image'
      ? 'upload'
      : initialMedia?.sourceType === 'external_url'
      ? 'url'
      : 'diagram'
  );

  // Visual Diagram Editor state
  const [diagram, setDiagram] = useState<DiagramEditorData>(
    () => initialMedia?.diagramData || PRESET_DIAGRAMS.binary_tree()
  );
  const [tool, setTool] = useState<'move' | 'add_node' | 'add_edge'>('move');
  const [newNodeShape, setNewNodeShape] = useState<'circle' | 'rect' | 'rounded' | 'diamond'>('circle');
  const [newNodeFill, setNewNodeFill] = useState<string>('#dbeafe');
  const [edgeDirected, setEdgeDirected] = useState<boolean>(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [edgeSourceId, setEdgeSourceId] = useState<string | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [showPreviewMode, setShowPreviewMode] = useState<boolean>(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Upload Image state
  const [uploadCaption, setUploadCaption] = useState<string>(initialMedia?.caption || '');
  const [uploadFileMeta, setUploadFileMeta] = useState<{
    fileName: string;
    mimeType: string;
    base64Data: string;
  } | null>(null);

  // External URL state
  const [externalUrl, setExternalUrl] = useState<string>(
    initialMedia?.sourceType === 'external_url' ? initialMedia.url : ''
  );
  const [externalCaption, setExternalCaption] = useState<string>(initialMedia?.caption || '');
  const [externalImgLoadError, setExternalImgLoadError] = useState<boolean>(false);

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedNode = useMemo(
    () => diagram.nodes.find((n) => n.id === selectedNodeId) || null,
    [diagram.nodes, selectedNodeId]
  );
  const selectedEdge = useMemo(
    () => diagram.edges.find((e) => e.id === selectedEdgeId) || null,
    [diagram.edges, selectedEdgeId]
  );

  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 340, y: 180 };
    const rect = svg.getBoundingClientRect();
    const x = Math.round(((clientX - rect.left) / rect.width) * (diagram.width || 680));
    const y = Math.round(((clientY - rect.top) / rect.height) * (diagram.height || 360));
    return {
      x: Math.max(36, Math.min((diagram.width || 680) - 36, x)),
      y: Math.max(42, Math.min((diagram.height || 360) - 32, y)),
    };
  };

  const handleCanvasClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (tool !== 'add_node') return;
    if ((e.target as Element).closest('[data-diagram-node="true"]')) return;
    const { x, y } = toSvgCoords(e.clientX, e.clientY);
    const nextIdx = diagram.nodes.length + 1;
    const newNode: DiagramNode = {
      id: `n-${Date.now()}-${nextIdx}`,
      label: `N${nextIdx}`,
      x,
      y,
      shape: newNodeShape,
      fill: newNodeFill,
    };
    setDiagram((prev) => ({ ...prev, nodes: [...prev.nodes, newNode] }));
    setSelectedNodeId(newNode.id);
    setSelectedEdgeId(null);
  };

  const handleNodeMouseDown = (e: React.MouseEvent, nodeId: string) => {
    e.stopPropagation();
    if (tool === 'add_edge') {
      if (!edgeSourceId) {
        setEdgeSourceId(nodeId);
      } else if (edgeSourceId === nodeId) {
        setEdgeSourceId(null);
      } else {
        const newEdge: DiagramEdge = {
          id: `e-${Date.now()}`,
          from: edgeSourceId,
          to: nodeId,
          directed: edgeDirected,
        };
        setDiagram((prev) => ({ ...prev, edges: [...prev.edges, newEdge] }));
        setSelectedEdgeId(newEdge.id);
        setSelectedNodeId(null);
        setEdgeSourceId(null);
      }
      return;
    }
    setSelectedNodeId(nodeId);
    setSelectedEdgeId(null);
    if (tool === 'move') {
      setDraggingNodeId(nodeId);
    }
  };

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!draggingNodeId || tool !== 'move') return;
    const { x, y } = toSvgCoords(e.clientX, e.clientY);
    setDiagram((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === draggingNodeId ? { ...n, x, y } : n)),
    }));
  };

  const handleSvgMouseUp = () => {
    setDraggingNodeId(null);
  };

  const updateSelectedNode = (patch: Partial<DiagramNode>) => {
    if (!selectedNodeId) return;
    setDiagram((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === selectedNodeId ? { ...n, ...patch } : n)),
    }));
  };

  const updateSelectedEdge = (patch: Partial<DiagramEdge>) => {
    if (!selectedEdgeId) return;
    setDiagram((prev) => ({
      ...prev,
      edges: prev.edges.map((ed) => (ed.id === selectedEdgeId ? { ...ed, ...patch } : ed)),
    }));
  };

  const deleteSelectedElement = () => {
    if (selectedNodeId) {
      setDiagram((prev) => ({
        ...prev,
        nodes: prev.nodes.filter((n) => n.id !== selectedNodeId),
        edges: prev.edges.filter((e) => e.from !== selectedNodeId && e.to !== selectedNodeId),
      }));
      setSelectedNodeId(null);
    } else if (selectedEdgeId) {
      setDiagram((prev) => ({
        ...prev,
        edges: prev.edges.filter((e) => e.id !== selectedEdgeId),
      }));
      setSelectedEdgeId(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/svg+xml', 'image/webp'];
    if (!allowed.includes(file.type) && !/\.(png|jpe?g|svg|webp)$/i.test(file.name)) {
      setErrorMsg('Please select a valid PNG, JPG, JPEG, SVG, or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('Image file size must be 5 MB or less.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setUploadFileMeta({
        fileName: file.name,
        mimeType: file.type || 'image/png',
        base64Data: String(reader.result || ''),
      });
    };
    reader.readAsDataURL(file);
  };

  const isExternalUrlValid = useMemo(() => {
    if (!externalUrl.trim()) return false;
    try {
      const u = new URL(externalUrl.trim());
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch {
      return false;
    }
  }, [externalUrl]);

  const handleSaveAndAttach = async () => {
    setErrorMsg(null);
    setIsSaving(true);
    try {
      if (activeTab === 'diagram') {
        if (diagram.nodes.length === 0) {
          setErrorMsg('Add at least one node before saving the diagram.');
          return;
        }
        const res = await apiRequest<{ media: QuizQuestionMedia }>('/api/quiz-media/diagram', {
          method: 'POST',
          body: JSON.stringify({
            diagramData: diagram,
            caption: diagram.title || `${diagram.kind.replace('_', ' ')} diagram`,
          }),
        });
        if (!res.ok || !res.data?.media) {
          setErrorMsg(res.error || 'Failed to save diagram.');
          return;
        }
        onAttach(res.data.media);
      } else if (activeTab === 'upload') {
        if (!uploadFileMeta) {
          setErrorMsg('Choose an image file to upload.');
          return;
        }
        const res = await apiRequest<{ media: QuizQuestionMedia }>('/api/quiz-media/upload', {
          method: 'POST',
          body: JSON.stringify({
            ...uploadFileMeta,
            caption: uploadCaption.trim() || uploadFileMeta.fileName,
          }),
        });
        if (!res.ok || !res.data?.media) {
          setErrorMsg(res.error || 'Failed to upload image.');
          return;
        }
        onAttach(res.data.media);
      } else {
        if (!isExternalUrlValid) {
          setErrorMsg('Enter a valid http:// or https:// image URL.');
          return;
        }
        const res = await apiRequest<{ media: QuizQuestionMedia }>('/api/quiz-media/external', {
          method: 'POST',
          body: JSON.stringify({
            url: externalUrl.trim(),
            caption: externalCaption.trim() || 'External Diagram Reference',
          }),
        });
        if (!res.ok || !res.data?.media) {
          setErrorMsg(res.error || 'Failed to validate external image URL.');
          return;
        }
        onAttach(res.data.media);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const nodeMap = new Map(diagram.nodes.map((n) => [n.id, n]));

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-4xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Shapes className="w-4 h-4 text-blue-600" />
              <span>Question Diagram &amp; Image Attachment Studio</span>
            </h3>
            <p className="text-[11px] text-slate-600">
              Create CS diagrams (Trees, Graphs, Flowcharts, Linked Lists, Stacks, Queues, Arrays), upload images, or attach external URLs.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-3 bg-white border-b border-slate-200 flex flex-wrap gap-2">
          {(
            [
              { id: 'diagram', label: 'Visual Diagram Editor', icon: Shapes },
              { id: 'upload', label: 'Upload Image (PNG/JPG/SVG/WebP)', icon: Upload },
              { id: 'url', label: 'External Image URL', icon: LinkIcon },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setActiveTab(t.id);
                }}
                className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 cursor-pointer ${
                  activeTab === t.id
                    ? 'border-blue-600 text-blue-700 bg-blue-50/50 rounded-t-lg'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
          {activeTab === 'diagram' && (
            <>
              {/* Templates + Title */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Load Diagram Template
                  </label>
                  <select
                    value={diagram.kind}
                    onChange={(e) => {
                      const k = e.target.value as DiagramTemplateKind;
                      setDiagram(PRESET_DIAGRAMS[k]());
                      setSelectedNodeId(null);
                      setSelectedEdgeId(null);
                      setEdgeSourceId(null);
                    }}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 font-semibold text-slate-800"
                  >
                    <option value="binary_tree">Binary Tree</option>
                    <option value="general_tree">General Tree</option>
                    <option value="graph">Graph (Vertices &amp; Edges)</option>
                    <option value="flowchart">Flowchart</option>
                    <option value="linked_list">Linked List</option>
                    <option value="stack">Stack</option>
                    <option value="queue">Queue</option>
                    <option value="array">Array Representation</option>
                    <option value="custom">Custom / Blank Start</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Diagram Title / Caption
                  </label>
                  <input
                    type="text"
                    value={diagram.title || ''}
                    onChange={(e) => setDiagram((prev) => ({ ...prev, title: e.target.value }))}
                    placeholder="e.g. Binary Search Tree Traversal"
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-800"
                  />
                </div>
              </div>

              {/* Editor Toolbar */}
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTool('move');
                      setEdgeSourceId(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-1 cursor-pointer ${
                      tool === 'move'
                        ? 'bg-blue-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-700'
                    }`}
                  >
                    <Move className="w-3.5 h-3.5" />
                    <span>Move / Select</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTool('add_node');
                      setEdgeSourceId(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-1 cursor-pointer ${
                      tool === 'add_node'
                        ? 'bg-blue-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-700'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Click Canvas to Add Node</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTool('add_edge');
                      setEdgeSourceId(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-1 cursor-pointer ${
                      tool === 'add_edge'
                        ? 'bg-blue-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-700'
                    }`}
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>
                      {edgeSourceId ? 'Click Target Node...' : 'Connect Nodes (Edge)'}
                    </span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPreviewMode((p) => !p)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-blue-600" />
                    <span>{showPreviewMode ? 'Back to Editor' : 'Final Preview'}</span>
                  </button>
                  {(selectedNodeId || selectedEdgeId) && (
                    <button
                      type="button"
                      onClick={deleteSelectedElement}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Selected</span>
                    </button>
                  )}
                </div>
              </div>

              {tool === 'add_node' && !showPreviewMode && (
                <div className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-[11px] text-blue-900">
                  <span className="font-semibold">New Node Shape:</span>
                  {(['circle', 'rect', 'rounded', 'diamond'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setNewNodeShape(s)}
                      className={`px-2 py-0.5 rounded border capitalize ${
                        newNodeShape === s
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-white border-blue-200 text-slate-700'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                  <span className="font-semibold ml-2">Color:</span>
                  {['#dbeafe', '#dcfce7', '#fef3c7', '#fee2e2', '#f1f5f9'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewNodeFill(c)}
                      style={{ backgroundColor: c }}
                      className={`w-5 h-5 rounded-full border-2 ${
                        newNodeFill === c ? 'border-slate-900' : 'border-slate-300'
                      }`}
                    />
                  ))}
                </div>
              )}

              {tool === 'add_edge' && !showPreviewMode && (
                <div className="flex items-center gap-3 px-3 py-2 rounded-lg bg-indigo-50 border border-indigo-200 text-[11px] text-indigo-900">
                  <label className="flex items-center gap-1.5 font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={edgeDirected}
                      onChange={(e) => setEdgeDirected(e.target.checked)}
                      className="accent-blue-600"
                    />
                    <span>Directed Arrow Edge</span>
                  </label>
                  <span>
                    {edgeSourceId
                      ? 'Now click the destination node to complete the connection.'
                      : 'Click the starting node, then click the target node.'}
                  </span>
                </div>
              )}

              {/* Canvas or Preview */}
              {showPreviewMode ? (
                <div className="p-4 rounded-xl border border-blue-200 bg-slate-50">
                  <DiagramSvgView
                    data={diagram}
                    className="w-full h-auto max-h-[360px] bg-white rounded-xl border border-slate-200"
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-slate-300 bg-slate-100 overflow-hidden select-none">
                  <svg
                    ref={svgRef}
                    viewBox={`0 0 ${diagram.width || 680} ${diagram.height || 360}`}
                    onClick={handleCanvasClick}
                    onMouseMove={handleSvgMouseMove}
                    onMouseUp={handleSvgMouseUp}
                    onMouseLeave={handleSvgMouseUp}
                    className={`w-full h-auto max-h-[360px] bg-white ${
                      tool === 'add_node' ? 'cursor-crosshair' : 'cursor-default'
                    }`}
                  >
                    <defs>
                      <marker
                        id="editor-arrow"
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

                    {diagram.title && (
                      <text
                        x={(diagram.width || 680) / 2}
                        y={22}
                        textAnchor="middle"
                        fontSize="13"
                        fontWeight="700"
                        fill="#0f172a"
                      >
                        {diagram.title}
                      </text>
                    )}

                    {diagram.edges.map((edge) => {
                      const from = nodeMap.get(edge.from);
                      const to = nodeMap.get(edge.to);
                      if (!from || !to) return null;
                      const dx = to.x - from.x;
                      const dy = to.y - from.y;
                      const dist = Math.hypot(dx, dy) || 1;
                      const offsetFrom = from.shape === 'rect' || from.shape === 'rounded' ? 28 : 22;
                      const offsetTo = to.shape === 'rect' || to.shape === 'rounded' ? 30 : 24;
                      const sx = dist > offsetFrom + offsetTo ? from.x + (dx / dist) * offsetFrom : from.x;
                      const sy = dist > offsetFrom + offsetTo ? from.y + (dy / dist) * offsetFrom : from.y;
                      const ex = dist > offsetFrom + offsetTo ? to.x - (dx / dist) * offsetTo : to.x;
                      const ey = dist > offsetFrom + offsetTo ? to.y - (dy / dist) * offsetTo : to.y;
                      const isSel = selectedEdgeId === edge.id;
                      const mx = (sx + ex) / 2;
                      const my = (sy + ey) / 2;

                      return (
                        <g
                          key={edge.id}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setSelectedEdgeId(edge.id);
                            setSelectedNodeId(null);
                          }}
                          className="cursor-pointer"
                        >
                          <line
                            x1={sx}
                            y1={sy}
                            x2={ex}
                            y2={ey}
                            stroke={isSel ? '#e11d48' : '#334155'}
                            strokeWidth={isSel ? 3 : 2}
                            markerEnd={edge.directed !== false ? 'url(#editor-arrow)' : undefined}
                          />
                          {edge.label && (
                            <g transform={`translate(${mx}, ${my})`}>
                              <rect
                                x={-16}
                                y={-10}
                                width={32}
                                height={20}
                                rx={4}
                                fill="#ffffff"
                                stroke={isSel ? '#e11d48' : '#cbd5e1'}
                              />
                              <text
                                x={0}
                                y={4}
                                textAnchor="middle"
                                fontSize="11"
                                fontWeight="700"
                                fill="#0f172a"
                              >
                                {edge.label}
                              </text>
                            </g>
                          )}
                        </g>
                      );
                    })}

                    {diagram.nodes.map((node) => {
                      const isSel = selectedNodeId === node.id || edgeSourceId === node.id;
                      const shape = node.shape || 'circle';
                      const boxW = Math.max(64, node.label.length * 8 + 24);
                      const stroke = isSel ? '#e11d48' : '#2563eb';
                      return (
                        <g
                          key={node.id}
                          data-diagram-node="true"
                          transform={`translate(${node.x}, ${node.y})`}
                          onMouseDown={(ev) => handleNodeMouseDown(ev, node.id)}
                          className="cursor-grab active:cursor-grabbing"
                        >
                          {shape === 'circle' && (
                            <circle
                              r={22}
                              fill={node.fill || '#eff6ff'}
                              stroke={stroke}
                              strokeWidth={isSel ? 3 : 2}
                            />
                          )}
                          {shape === 'rect' && (
                            <rect
                              x={-boxW / 2}
                              y={-19}
                              width={boxW}
                              height={38}
                              fill={node.fill || '#eff6ff'}
                              stroke={stroke}
                              strokeWidth={isSel ? 3 : 2}
                            />
                          )}
                          {shape === 'rounded' && (
                            <rect
                              x={-boxW / 2}
                              y={-19}
                              width={boxW}
                              height={38}
                              rx={12}
                              fill={node.fill || '#eff6ff'}
                              stroke={stroke}
                              strokeWidth={isSel ? 3 : 2}
                            />
                          )}
                          {shape === 'diamond' && (
                            <polygon
                              points={`0,-28 ${Math.max(46, boxW / 2 + 12)},0 0,28 ${-Math.max(46, boxW / 2 + 12)},0`}
                              fill={node.fill || '#fef3c7'}
                              stroke={stroke}
                              strokeWidth={isSel ? 3 : 2}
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
                            {node.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}

              {/* Selected Node or Edge Property Editor */}
              {selectedNode && !showPreviewMode && (
                <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Node Value / Label
                    </label>
                    <input
                      type="text"
                      value={selectedNode.label}
                      onChange={(e) => updateSelectedNode({ label: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-900 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Shape</label>
                    <select
                      value={selectedNode.shape || 'circle'}
                      onChange={(e) =>
                        updateSelectedNode({
                          shape: e.target.value as DiagramNode['shape'],
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-800"
                    >
                      <option value="circle">Circle (Tree / Graph Vertex)</option>
                      <option value="rect">Rectangle (Array / List / Step)</option>
                      <option value="rounded">Rounded (Start / End / Pointer)</option>
                      <option value="diamond">Diamond (Flowchart Condition)</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Fill Color</label>
                    <div className="flex items-center gap-2 py-1">
                      {['#dbeafe', '#dcfce7', '#fef3c7', '#fee2e2', '#f1f5f9'].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => updateSelectedNode({ fill: c })}
                          style={{ backgroundColor: c }}
                          className={`w-6 h-6 rounded-full border-2 ${
                            selectedNode.fill === c ? 'border-slate-900' : 'border-slate-300'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {selectedEdge && !showPreviewMode && (
                <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Edge Label / Weight
                    </label>
                    <input
                      type="text"
                      value={selectedEdge.label || ''}
                      onChange={(e) => updateSelectedEdge({ label: e.target.value })}
                      placeholder="e.g. 5 or Yes / No"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-900"
                    />
                  </div>
                  <label className="flex items-center gap-2 font-semibold text-slate-800 pt-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedEdge.directed !== false}
                      onChange={(e) => updateSelectedEdge({ directed: e.target.checked })}
                      className="accent-blue-600 w-4 h-4"
                    />
                    <span>Show Directional Arrow</span>
                  </label>
                </div>
              )}
            </>
          )}

          {activeTab === 'upload' && (
            <div className="space-y-4">
              <label className="block border-2 border-dashed border-blue-300 rounded-2xl p-6 text-center bg-blue-50/40 hover:bg-blue-50/70 transition-colors cursor-pointer">
                <Upload className="w-8 h-8 text-blue-600 mx-auto mb-2" />
                <span className="font-bold text-slate-800 block">
                  Choose Diagram / Image File (PNG, JPG, JPEG, SVG, WebP — Max 5 MB)
                </span>
                <span className="text-[11px] text-slate-500 mt-1 block">
                  Uploaded images are stored securely on the server and rendered accurately across all student devices.
                </span>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.svg,.webp,image/png,image/jpeg,image/svg+xml,image/webp"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              {uploadFileMeta && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="text-xs font-semibold text-slate-800">
                    Preview: {uploadFileMeta.fileName}
                  </div>
                  <div className="bg-white rounded-lg border border-slate-200 p-3 flex justify-center">
                    <img
                      src={uploadFileMeta.base64Data}
                      alt={uploadFileMeta.fileName}
                      className="max-h-64 w-auto object-contain"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Image Caption (Optional)
                </label>
                <input
                  type="text"
                  value={uploadCaption}
                  onChange={(e) => setUploadCaption(e.target.value)}
                  placeholder="e.g. Figure 1: AVL Tree Rotation"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-800"
                />
              </div>
            </div>
          )}

          {activeTab === 'url' && (
            <div className="space-y-4">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  External Diagram / Image URL (https:// or http://)
                </label>
                <input
                  type="url"
                  value={externalUrl}
                  onChange={(e) => {
                    setExternalUrl(e.target.value);
                    setExternalImgLoadError(false);
                  }}
                  placeholder="https://example.com/diagrams/binary-tree.png"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 font-mono"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Caption (Optional)
                </label>
                <input
                  type="text"
                  value={externalCaption}
                  onChange={(e) => setExternalCaption(e.target.value)}
                  placeholder="e.g. Graph Traversal Example"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-800"
                />
              </div>

              {isExternalUrlValid && (
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <span className="text-[11px] font-semibold text-slate-700 block">
                    Live Image URL Preview
                  </span>
                  {externalImgLoadError ? (
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                      Could not load preview from this URL in browser. Verify the link is publicly reachable.
                    </div>
                  ) : (
                    <div className="bg-white rounded-lg border border-slate-200 p-3 flex justify-center">
                      <img
                        src={externalUrl.trim()}
                        alt={externalCaption || 'External preview'}
                        referrerPolicy="no-referrer"
                        onError={() => setExternalImgLoadError(true)}
                        className="max-h-60 w-auto object-contain"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={() => void handleSaveAndAttach()}
            className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>{isSaving ? 'Saving...' : 'Save & Attach to Question'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
