export type NodeType = 'idea' | 'task' | 'goal';
export type NodeColor = 'sky' | 'teal' | 'emerald' | 'lime' | 'amber' | 'orange' | 'red' | 'purple';
export type ImageFit = 'cover' | 'contain';

export interface MindMapNode {
  id: string;
  x: number;
  y: number;
  text: string;
  width: number;
  height: number;
  layer: number;
  imageUrl?: string;
  imageFit?: ImageFit;
  originalImageWidth?: number;
  originalImageHeight?: number;
  type: NodeType;
  color?: NodeColor;
  groupId?: string;
}

export interface MindMapEdge {
  id: string;
  sourceId: string;
  targetId: string;
}

export interface MindMapGroup {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isCollapsed: boolean;
  label: string;
}