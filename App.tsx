import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { MindMapNode, MindMapEdge, NodeType, NodeColor, MindMapGroup, ImageFit } from './types';
import Toolbar from './components/Toolbar';
import MindMapCanvas from './components/MindMapCanvas';
import { translations } from './translations';
import { GroupIcon } from './components/icons';

declare const html2canvas: any;

const App: React.FC = () => {
  const [nodes, setNodes] = useState<MindMapNode[]>([]);
  const [edges, setEdges] = useState<MindMapEdge[]>([]);
  const [groups, setGroups] = useState<MindMapGroup[]>([]);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [language, setLanguage] = useState<'en' | 'sv'>('en');
  
  const t = translations[language];
  
  const [title, setTitle] = useState(t.title);
  const [isEditingTitle, setIsEditingTitle] = useState(false);

  useEffect(() => {
    setTitle(t.title);
  }, [t.title]);

  const draggingState = useRef<{ elementId: string | null; type: 'node' | 'group', offsetX: number; offsetY: number }>({ elementId: null, type: 'node', offsetX: 0, offsetY: 0 });
  const connectingState = useRef<{ sourceNodeId: string | null }>({ sourceNodeId: null });
  const [tempLineEnd, setTempLineEnd] = useState<{ x: number; y: number } | null>(null);
  
  const canvasRef = useRef<HTMLDivElement>(null);

  const updateNodeLayers = useCallback(() => {
    setNodes(currentNodes => {
      if (currentNodes.length === 0) return [];
      
      const newNodes = JSON.parse(JSON.stringify(currentNodes));
      const rootNode = newNodes[0];
      if (!rootNode) return newNodes;

      const adj: { [key: string]: string[] } = {};
      edges.forEach(edge => {
        if (!adj[edge.sourceId]) adj[edge.sourceId] = [];
        adj[edge.sourceId].push(edge.targetId);
      });

      newNodes.forEach((n: MindMapNode) => n.layer = Infinity);
      
      const queue: { id: string; layer: number }[] = [{ id: rootNode.id, layer: 0 }];
      const visited = new Set<string>([rootNode.id]);
      
      while (queue.length > 0) {
          const { id, layer } = queue.shift()!;
          const node = newNodes.find((n: MindMapNode) => n.id === id);
          if(node) node.layer = layer;

          (adj[id] || []).forEach(childId => {
              if (!visited.has(childId)) {
                  visited.add(childId);
                  queue.push({ id: childId, layer: layer + 1 });
              }
          });
      }
      
      newNodes.forEach((n: MindMapNode) => {
        if(n.layer === Infinity) n.layer = 0; // disconnected nodes are layer 0
      });

      return newNodes;
    });
  }, [edges]);

  useEffect(() => {
    updateNodeLayers();
  }, [edges, updateNodeLayers]);

  const deleteNodes = useCallback((nodeIds: string[]) => {
      setNodes(prev => prev.filter(n => !nodeIds.includes(n.id)));
      setEdges(prev => prev.filter(e => !nodeIds.includes(e.sourceId) && !nodeIds.includes(e.targetId)));
      setSelectedNodeIds([]);
  }, []);

  const addLinkedNode = useCallback((sourceNodeId: string) => {
    const sourceNode = nodes.find(n => n.id === sourceNodeId);
    if (!sourceNode) return;

    // Find siblings to position new node correctly
    const childEdges = edges.filter(edge => edge.sourceId === sourceNodeId);
    const childNodes = childEdges.map(edge => nodes.find(n => n.id === edge.targetId)).filter((n): n is MindMapNode => !!n);

    const newY = childNodes.length > 0
      ? Math.max(...childNodes.map(n => n.y + n.height)) + 20 // 20px gap
      : sourceNode.y;
    
    const newX = sourceNode.x + sourceNode.width + 100; // 100px gap

    // Determine new node type for different shape
    let newNodeType: NodeType = 'idea';
    if (sourceNode.type === 'goal') {
        newNodeType = 'task';
    } else if (sourceNode.type === 'task') {
        newNodeType = 'idea';
    }

    const newNode: MindMapNode = {
        id: crypto.randomUUID(),
        x: newX,
        y: newY,
        text: t.newNodeText,
        width: 180,
        height: 80,
        layer: sourceNode.layer + 1,
        type: newNodeType,
    };

    const newEdge: MindMapEdge = {
        id: crypto.randomUUID(),
        sourceId: sourceNodeId,
        targetId: newNode.id,
    };

    setNodes(prev => [...prev, newNode]);
    setEdges(prev => [...prev, newEdge]);
    setSelectedNodeIds([newNode.id]);
    setEditingNodeId(newNode.id);
  }, [nodes, edges, t.newNodeText]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
        if (editingNodeId) return; // Don't trigger shortcuts while editing text

        if ((e.key === 'Delete' || e.key === 'Backspace') && selectedNodeIds.length > 0) {
            deleteNodes(selectedNodeIds);
        } else if (e.altKey && e.key === 'Enter') {
            if (selectedNodeIds.length === 1) {
                e.preventDefault();
                addLinkedNode(selectedNodeIds[0]);
            }
        }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedNodeIds, editingNodeId, addLinkedNode, deleteNodes]);
  
  useEffect(() => {
    const PADDING = 40;
    if (groups.length === 0) return;

    setGroups(currentGroups => {
        let needsUpdate = false;
        const updatedGroups = currentGroups.map(group => {
            const memberNodes = nodes.filter(node => node.groupId === group.id);
            if (memberNodes.length === 0) {
                return group;
            }

            const minX = Math.min(...memberNodes.map(n => n.x)) - PADDING;
            const minY = Math.min(...memberNodes.map(n => n.y)) - PADDING;
            const maxX = Math.max(...memberNodes.map(n => n.x + n.width)) + PADDING;
            const maxY = Math.max(...memberNodes.map(n => n.y + n.height)) + PADDING;

            const newWidth = maxX - minX;
            const newHeight = maxY - minY;

            if (group.x !== minX || group.y !== minY || group.width !== newWidth || group.height !== newHeight) {
                needsUpdate = true;
                return { ...group, x: minX, y: minY, width: newWidth, height: newHeight };
            }
            return group;
        });

        if (needsUpdate) {
            return updatedGroups;
        }
        return currentGroups;
    });
  }, [nodes, groups.length]);


  const addNode = (type: NodeType = 'idea') => {
    const nodeTextMap: { [key in NodeType]: string } = {
        idea: t.newIdeaText,
        task: t.newTaskText,
        goal: t.newGoalText,
    };
    const newNode: MindMapNode = {
      id: crypto.randomUUID(),
      x: 100 + (nodes.length % 5) * 50,
      y: 100 + Math.floor(nodes.length / 5) * 150,
      text: nodeTextMap[type],
      width: 180,
      height: 80,
      layer: 0,
      type: type,
    };
    setNodes(prev => [...prev, newNode]);
    setSelectedNodeIds([newNode.id]);
    setEditingNodeId(newNode.id);
  };
  
  const handleNodeMouseDown = (e: React.MouseEvent, nodeId: string) => {
    e.stopPropagation();
    setEditingNodeId(null);
    
    if (e.shiftKey) {
        setSelectedNodeIds(prev => 
            prev.includes(nodeId) ? prev.filter(id => id !== nodeId) : [...prev, nodeId]
        );
    } else {
        if (!selectedNodeIds.includes(nodeId)) {
            setSelectedNodeIds([nodeId]);
        }
    }
    
    const node = nodes.find(n => n.id === nodeId);
    if (node) {
        const canvasRect = canvasRef.current?.getBoundingClientRect();
        const clientX = e.clientX - (canvasRect?.left || 0);
        const clientY = e.clientY - (canvasRect?.top || 0);
        draggingState.current = {
            elementId: nodeId,
            type: 'node',
            offsetX: clientX - node.x,
            offsetY: clientY - node.y,
        };
    }
  };

  const handleGroupMouseDown = (e: React.MouseEvent, groupId: string) => {
    e.stopPropagation();
    setSelectedNodeIds([]);
    const group = groups.find(g => g.id === groupId);
    if (group) {
        const canvasRect = canvasRef.current?.getBoundingClientRect();
        const clientX = e.clientX - (canvasRect?.left || 0);
        const clientY = e.clientY - (canvasRect?.top || 0);
        draggingState.current = {
            elementId: groupId,
            type: 'group',
            offsetX: clientX - group.x,
            offsetY: clientY - group.y,
        };
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent) => {
    const canvasRect = canvasRef.current?.getBoundingClientRect();
    const clientX = e.clientX - (canvasRect?.left || 0);
    const clientY = e.clientY - (canvasRect?.top || 0);
    const { elementId, type, offsetX, offsetY } = draggingState.current;

    if (elementId) {
      const newX = clientX - offsetX;
      const newY = clientY - offsetY;

      if (type === 'node') {
        const isMultiDrag = selectedNodeIds.length > 1 && selectedNodeIds.includes(elementId);
        setNodes(prev => {
            const mainNode = prev.find(n => n.id === elementId);
            if (!mainNode) return prev;

            const deltaX = newX - mainNode.x;
            const deltaY = newY - mainNode.y;

            if (isMultiDrag) {
                const selectedIdsSet = new Set(selectedNodeIds);
                return prev.map(n => 
                    selectedIdsSet.has(n.id) 
                    ? { ...n, x: n.x + deltaX, y: n.y + deltaY } 
                    : n
                );
            } else {
                return prev.map(n => 
                    n.id === elementId ? { ...n, x: newX, y: newY } : n
                );
            }
        });
      } else if (type === 'group') {
        const group = groups.find(g => g.id === elementId);
        if (!group) return;
        
        const deltaX = newX - group.x;
        const deltaY = newY - group.y;

        setGroups(prev => prev.map(g => g.id === elementId ? { ...g, x: newX, y: newY } : g));
        setNodes(prev => prev.map(n => n.groupId === elementId ? { ...n, x: n.x + deltaX, y: n.y + deltaY } : n));
      }

    } else if (connectingState.current.sourceNodeId) {
        setTempLineEnd({x: clientX, y: clientY});
    }
  };

  const handleCanvasMouseUp = () => {
    draggingState.current.elementId = null;
    connectingState.current.sourceNodeId = null;
    setTempLineEnd(null);
  };

  const handleCanvasClick = () => {
    setSelectedNodeIds([]);
    setEditingNodeId(null);
  };

  const handleNodeDoubleClick = (nodeId: string) => {
    setEditingNodeId(nodeId);
  };

  const updateNodeText = (nodeId: string, text: string) => {
    setNodes(prev =>
      prev.map(n =>
        n.id === nodeId ? { ...n, text } : n
      )
    );
  };

  const stopEditing = () => {
    setEditingNodeId(null);
  };
  
  const updateNodeColor = (nodeId: string, color: NodeColor) => {
    setNodes(prev => prev.map(n => n.id === nodeId ? { ...n, color } : n));
  };
    
  const updateNodeSize = useCallback((nodeId: string, width: number, height: number) => {
    setNodes(prev =>
      prev.map(n =>
        n.id === nodeId && (n.width !== width || n.height !== height)
          ? { ...n, width, height }
          : n
      )
    );
  }, []);

  const updateNodeImageFit = useCallback((nodeId: string, fit: ImageFit) => {
    setNodes(prev => prev.map(n => n.id === nodeId ? { ...n, imageFit: fit } : n));
  }, []);

  const handleConnectStart = (e: React.MouseEvent, nodeId: string) => {
    e.stopPropagation();
    connectingState.current.sourceNodeId = nodeId;
  };
  
  const handleConnectEnd = (e: React.MouseEvent, targetNodeId: string) => {
      e.stopPropagation();
      const { sourceNodeId } = connectingState.current;
      if (sourceNodeId && sourceNodeId !== targetNodeId) {
          const newEdge: MindMapEdge = {
              id: crypto.randomUUID(),
              sourceId: sourceNodeId,
              targetId: targetNodeId,
          };
          setEdges(prev => [...prev, newEdge]);
      }
      handleCanvasMouseUp();
  };

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = error => reject(error);
    });
  };

  const handleImageUpload = async (nodeId: string, file: File) => {
    const base64 = await fileToBase64(file);
    const image = new Image();
    image.src = base64;
    image.onload = () => {
      setNodes(prev =>
        prev.map(n =>
          n.id === nodeId ? { 
            ...n, 
            imageUrl: base64,
            originalImageWidth: image.naturalWidth,
            originalImageHeight: image.naturalHeight,
           } : n
        )
      );
    };
  };
  
  const toggleLanguage = () => {
    setLanguage(prev => (prev === 'en' ? 'sv' : 'en'));
  };

  const handleDownloadPng = async () => {
    if (nodes.length === 0 || !canvasRef.current) return;

    const prevSelectedIds = [...selectedNodeIds];
    setSelectedNodeIds([]); // Deselect to hide UI elements for capture

    await new Promise(resolve => setTimeout(resolve, 50));

    try {
        const element = canvasRef.current!;
        const padding = 50;

        const minX = Math.min(...nodes.map(n => n.x));
        const minY = Math.min(...nodes.map(n => n.y));
        const maxX = Math.max(...nodes.map(n => n.x + n.width));
        const maxY = Math.max(...nodes.map(n => n.y + n.height));

        const canvas = await html2canvas(element, {
            backgroundColor: '#f3f4f6',
            x: minX - padding,
            y: minY - padding,
            width: maxX - minX + padding * 2,
            height: maxY - minY + padding * 2,
            windowWidth: element.scrollWidth,
            windowHeight: element.scrollHeight,
            useCORS: true,
        });

        const dataUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = `${title.replace(/ /g, '_')}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    } catch (error) {
        console.error("Failed to download mind map:", error);
    } finally {
        setSelectedNodeIds(prevSelectedIds); // Restore selection
    }
  };

  const groupSelectedNodes = () => {
    if (selectedNodeIds.length < 2) return;
    const selected = nodes.filter(n => selectedNodeIds.includes(n.id) && !n.groupId);
    if(selected.length < 2) return;

    const PADDING = 40;
    const minX = Math.min(...selected.map(n => n.x)) - PADDING;
    const minY = Math.min(...selected.map(n => n.y)) - PADDING;
    const maxX = Math.max(...selected.map(n => n.x + n.width)) + PADDING;
    const maxY = Math.max(...selected.map(n => n.y + n.height)) + PADDING;

    const newGroupId = crypto.randomUUID();
    const newGroup: MindMapGroup = {
      id: newGroupId,
      x: minX,
      y: minY,
      width: maxX - minX,
      height: maxY - minY,
      isCollapsed: false,
      label: `Group ${groups.length + 1}`,
    };

    setGroups(prev => [...prev, newGroup]);
    const selectedIdsSet = new Set(selectedNodeIds);
    setNodes(prev => prev.map(n => selectedIdsSet.has(n.id) ? { ...n, groupId: newGroupId } : n));
    setSelectedNodeIds([]);
  };

  const ungroupNodes = (groupId: string) => {
      setGroups(prev => prev.filter(g => g.id !== groupId));
      setNodes(prev => prev.map(n => n.groupId === groupId ? { ...n, groupId: undefined } : n));
  };

  const toggleGroupCollapse = (groupId: string) => {
    setGroups(prev => prev.map(g => g.id === groupId ? { ...g, isCollapsed: !g.isCollapsed } : g));
  };

  return (
    <div className="w-screen h-screen font-sans text-gray-900 flex flex-col">
      <header className="flex-shrink-0 z-20 relative">
        <div className="bg-white/80 backdrop-blur-sm shadow-sm p-4 flex justify-center items-center">
            <button
                onClick={handleDownloadPng}
                className="absolute left-4 top-1/2 -translate-y-1/2 bg-gray-200 hover:bg-gray-300 text-gray-700 font-semibold py-1 px-3 rounded-md transition-colors text-sm"
            >
                {t.downloadPng}
            </button>
            <div className="text-center" onDoubleClick={() => setIsEditingTitle(true)}>
                {isEditingTitle ? (
                    <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        onBlur={() => setIsEditingTitle(false)}
                        onKeyDown={(e) => { if (e.key === 'Enter') setIsEditingTitle(false); }}
                        className="text-2xl font-bold text-gray-700 bg-transparent text-center border-b-2 border-blue-500 focus:outline-none"
                        autoFocus
                    />
                ) : (
                    <h1 className="text-2xl font-bold text-gray-700 cursor-pointer">{title}</h1>
                )}
                <p className="text-sm text-gray-500">{t.subtitle}</p>
            </div>
            <button 
              onClick={toggleLanguage} 
              className="absolute right-4 top-1/2 -translate-y-1/2 bg-gray-200 hover:bg-gray-300 text-gray-700 font-semibold py-1 px-3 rounded-md transition-colors text-sm"
            >
                {language === 'en' ? 'Svenska' : 'English'}
            </button>
        </div>
      </header>
      <main className="flex-grow relative" ref={canvasRef}>
        <Toolbar addNode={addNode} t={t} />
        {selectedNodeIds.filter(id => !nodes.find(n => n.id === id)?.groupId).length > 1 && (
            <div className="absolute top-4 left-4 z-10">
                <button
                    onClick={groupSelectedNodes}
                    className="flex items-center justify-center px-4 py-2 bg-green-500 text-white rounded-md hover:bg-green-600 focus:outline-none focus:ring-2 focus:ring-green-500 focus:ring-offset-2 transition-colors shadow-lg"
                >
                    <GroupIcon />
                    Group Selected
                </button>
            </div>
        )}
        <MindMapCanvas
          nodes={nodes}
          edges={edges}
          groups={groups}
          selectedNodeIds={selectedNodeIds}
          editingNodeId={editingNodeId}
          connectingInfo={{sourceNodeId: connectingState.current.sourceNodeId, tempLineEnd}}
          onNodeMouseDown={handleNodeMouseDown}
          onCanvasMouseMove={handleCanvasMouseMove}
          onCanvasMouseUp={handleCanvasMouseUp}
          onCanvasClick={handleCanvasClick}
          onNodeDoubleClick={handleNodeDoubleClick}
          onConnectStart={handleConnectStart}
          onConnectEnd={handleConnectEnd}
          updateNodeText={updateNodeText}
          handleImageUpload={handleImageUpload}
          onEnterPress={stopEditing}
          updateNodeColor={updateNodeColor}
          stopEditing={stopEditing}
          onGroupMouseDown={handleGroupMouseDown}
          toggleGroupCollapse={toggleGroupCollapse}
          onGroupDoubleClick={ungroupNodes}
          updateNodeSize={updateNodeSize}
          updateNodeImageFit={updateNodeImageFit}
        />
      </main>
    </div>
  );
};

export default App;