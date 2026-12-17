import { type ConnectionLineComponentProps, type ConnectionLineComponent, type ConnectionLineType } from '@xyflow/react';
import type { PipelineNodeData } from '../types/pipeline';

/**
 * Custom connection line that uses actual handle positions for replicate nodes.
 * Replicate nodes have handles at specific percentages (40%/60% for 2 outputs, etc.)
 */
const CustomConnectionLine: ConnectionLineComponent = ({
  fromX,
  fromY,
  toX,
  toY,
  fromHandle,
  fromNode,
  connectionLineType = 'bezier' as ConnectionLineType,
  ...props
}: ConnectionLineComponentProps) => {
  // For replicate source handles, adjust the start position based on handle ID
  let adjustedFromX = fromX;
  let adjustedFromY = fromY;
  
  if (fromHandle?.type === 'source' && fromHandle.id?.startsWith('out-')) {
    const index = parseInt(fromHandle.id.replace('out-', ''), 10);
    
    // Get the number of outputs from the node data
    const outputs = (fromNode?.data as PipelineNodeData & { outputs?: number })?.outputs ?? 2;
    
    // Calculate percentage based on handle index and total outputs
    let percentage: number;
    if (outputs === 2) {
      const positions = [40, 60];
      percentage = positions[index] ?? 50;
    } else if (outputs === 3) {
      const positions = [30, 50, 70];
      percentage = positions[index] ?? 50;
    } else {
      // 4+ outputs: evenly distributed from 10% to 90%
      const firstPos = 10;
      const lastPos = 90;
      const step = (lastPos - firstPos) / (outputs - 1);
      percentage = firstPos + index * step;
    }
    
    // Use fromNode.position (top-left) and fromNode.width/height for accurate positioning
    // fromNode.position is the top-left corner of the node
    const nodeWidth = fromNode?.width ?? 256;
    const nodeHeight = fromNode?.height ?? 60; // approximate default height
    const nodeLeft = fromNode?.position?.x ?? fromX - (nodeWidth / 2);
    const nodeTop = fromNode?.position?.y ?? fromY - (nodeHeight / 2);
    
    // Handle is at bottom border (bottom: -4px in CSS means center of handle at border)
    adjustedFromX = nodeLeft + (percentage / 100) * nodeWidth;
    adjustedFromY = nodeTop + nodeHeight; // bottom border
  }
  
  // Calculate the path
  const getPath = () => {
    const dx = toX - adjustedFromX;
    const dy = toY - adjustedFromY;
    
    if (connectionLineType === 'straight') {
      return `M${adjustedFromX},${adjustedFromY} L${toX},${toY}`;
    }
    
    if (connectionLineType === 'step') {
      const midY = adjustedFromY + dy / 2;
      return `M${adjustedFromX},${adjustedFromY} L${adjustedFromX},${midY} L${toX},${midY} L${toX},${toY}`;
    }
    
    // Bezier (default)
    const cpOffset = Math.min(Math.abs(dx) / 2, Math.abs(dy) / 2, 100);
    const cp1x = adjustedFromX;
    const cp1y = adjustedFromY + (dy > 0 ? cpOffset : -cpOffset);
    const cp2x = toX;
    const cp2y = toY - (dy > 0 ? cpOffset : -cpOffset);
    
    return `M${adjustedFromX},${adjustedFromY} C${cp1x},${cp1y} ${cp2x},${cp2y} ${toX},${toY}`;
  };
  
  return (
    <path
      d={getPath()}
      stroke="currentColor"
      strokeWidth={1.5}
      fill="none"
      style={{ color: '#737781', ...(props as any).style }}
      {...props}
    />
  );
};

export default CustomConnectionLine;