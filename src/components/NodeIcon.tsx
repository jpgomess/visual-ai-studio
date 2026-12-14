import {
  Activity,
  ArrowRightCircle,
  Boxes,
  Database,
  GitMerge,
  Grid3x3,
  Layers,
  Minimize2,
  PlayCircle,
  Plus,
  Scissors,
  Sliders,
  Target,
} from 'lucide-react';
import type { NodeKind } from '../types/pipeline';

export function NodeIcon({ kind, size = 13 }: { kind: NodeKind; size?: number }) {
  const props = { size };
  switch (kind) {
    case 'input':
      return <ArrowRightCircle {...props} />;
    case 'dataset':
      return <Database {...props} />;
    case 'preprocess':
      return <Sliders {...props} />;
    case 'dense':
      return <Layers {...props} />;
    case 'conv2d':
      return <Grid3x3 {...props} />;
    case 'batchnorm':
      return <Activity {...props} />;
    case 'dropout':
      return <Scissors {...props} />;
    case 'flatten':
      return <Minimize2 {...props} />;
    case 'add':
      return <Plus {...props} />;
    case 'concat':
      return <GitMerge {...props} />;
    case 'output':
      return <Target {...props} />;
    case 'model_ref':
      return <Boxes {...props} />;
    case 'trainer':
      return <PlayCircle {...props} />;
  }
}
