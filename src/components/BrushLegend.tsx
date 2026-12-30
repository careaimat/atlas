import React from 'react';
import { Eraser } from 'lucide-react';
import type { BrushLegendProps, BrushTool } from '../types/atlas';

interface ToolSpec {
  id: BrushTool;
  label: string;
  keyHint: string;
}

const TOOLS: ToolSpec[] = [
  { id: 'lived', label: 'Lived', keyHint: '1' },
  { id: 'explored', label: 'Explored', keyHint: '2' },
  { id: 'short_stop', label: 'Short stop', keyHint: '3' },
  { id: 'transit', label: 'Transit', keyHint: '4' },
  { id: 'wishlist', label: 'Wishlist', keyHint: '5' },
  { id: 'erase', label: 'Erase', keyHint: '6' },
];

function ToolSwatch({ tool }: { tool: BrushTool }) {
  if (tool === 'transit') {
    return (
      <span className="atlas-swatch atlas-swatch--transit-ring" aria-hidden="true" />
    );
  }
  if (tool === 'wishlist') {
    return <span className="atlas-swatch atlas-swatch--wishlist-diamond" aria-hidden="true" />;
  }
  if (tool === 'erase') {
    return (
      <span className="atlas-swatch atlas-swatch--erase" aria-hidden="true">
        <Eraser size={10} strokeWidth={1.6} />
      </span>
    );
  }
  return <span className={`atlas-swatch atlas-swatch--${tool}`} aria-hidden="true" />;
}

export const BrushLegend: React.FC<BrushLegendProps> = ({
  activeTool,
  citiesByTier,
  rules,
  diffActive,
  onSelectTool,
}) => {
  return (
    <div
      className={`atlas-brush-legend ${diffActive ? 'atlas-brush-legend--diff' : ''}`}
      role="region"
      aria-label="Pin tier selector"
    >
      <div className="atlas-brush-legend__tools" role="radiogroup" aria-label="Active pin tier">
        {TOOLS.map((tool) => {
          const active = activeTool === tool.id;
          const count = tool.id === 'erase' ? null : citiesByTier[tool.id];
          const mutedByRule = tool.id === 'transit' && !rules.includeTransits;

          return (
            <button
              key={tool.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={`atlas-brush-btn ${active ? 'atlas-brush-btn--active' : ''} ${
                mutedByRule ? 'atlas-brush-btn--excluded' : ''
              }`}
              onClick={() => onSelectTool(tool.id)}
              title={
                mutedByRule
                  ? `${tool.label} (${tool.keyHint}), not counted under your rules`
                  : `${tool.label} (${tool.keyHint})`
              }
            >
              <ToolSwatch tool={tool.id} />
              <span className="atlas-brush-btn__label">{tool.label}</span>
              {count !== null && count > 0 && (
                <span className="atlas-brush-btn__count atlas-mono">{count}</span>
              )}
              <kbd className="atlas-brush-btn__key" aria-hidden="true">{tool.keyHint}</kbd>
            </button>
          );
        })}
      </div>

    </div>
  );
};

export default BrushLegend;
