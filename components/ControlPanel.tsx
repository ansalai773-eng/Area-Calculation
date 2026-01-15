import React, { useState, useEffect } from 'react';
import { ProjectParams, TowerShape, Point, PlotMode } from '../types';
import { Settings2, Grid3X3, Layers, Box, MapPin, LayoutTemplate, Building, Move, Home, Plus, Trash2, Compass, Percent, RotateCw, Hand } from 'lucide-react';

interface ControlPanelProps {
  params: ProjectParams;
  onChange: (newParams: ProjectParams) => void;
  onClearManual?: () => void;
}

const InputGroup = ({ label, icon: Icon, children }: { label: string, icon: any, children?: React.ReactNode }) => (
  <div className="mb-6 border-b border-slate-200 pb-4 last:border-0">
    <div className="flex items-center gap-2 mb-3 text-slate-700 font-semibold">
      <Icon size={18} />
      <span>{label}</span>
    </div>
    <div className="space-y-3">
      {children}
    </div>
  </div>
);

const NumberInput = ({ label, value, onChange, min = -1000, max = 500000, step = 1, unit = 'm', disabled = false }: any) => (
  <div className={`flex justify-between items-center text-sm ${disabled ? 'opacity-50' : ''}`}>
    <label className="text-slate-600">{label}</label>
    <div className="flex items-center gap-2">
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
        className="w-24 px-2 py-1 border border-slate-300 rounded text-right focus:ring-2 focus:ring-blue-500 outline-none disabled:bg-slate-100"
        step={step}
        min={min}
        max={max}
        disabled={disabled}
      />
      <span className="text-xs text-slate-400 w-6">{unit}</span>
    </div>
  </div>
);

const CoordinateInput = ({ value, onChange, placeholder }: { value: number, onChange: (val: number) => void, placeholder: string }) => {
  const [localValue, setLocalValue] = useState(value.toString());

  useEffect(() => {
    // Sync local state with prop only if they diverge significantly (avoids overriding partial inputs like "1.")
    if (parseFloat(localValue) !== value && localValue !== "" && localValue !== "-") {
        setLocalValue(value.toString());
    }
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVal = e.target.value;
    setLocalValue(newVal);
    const num = parseFloat(newVal);
    if (!isNaN(num)) {
      onChange(num);
    } else if (newVal === "" || newVal === "-") {
      onChange(0);
    }
  };

  return (
    <input 
      type="number" 
      step="any"
      value={localValue} 
      onChange={handleChange} 
      className="w-full text-xs p-1 border border-slate-300 rounded font-mono text-right focus:ring-1 focus:ring-blue-500 outline-none" 
      placeholder={placeholder} 
    />
  );
};

const CoordinateEditor = ({ initialPoints, onCommit }: { initialPoints: Point[], onCommit: (p: Point[]) => void }) => {
  const [points, setPoints] = useState<Point[]>(initialPoints);
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    setPoints(initialPoints);
    setIsDirty(false);
  }, [initialPoints]);

  const updatePoint = (index: number, field: keyof Point, value: number) => {
    const newPoints = [...points];
    newPoints[index] = { ...newPoints[index], [field]: value };
    setPoints(newPoints);
    setIsDirty(true);
  };

  const addPoint = () => {
    const last = points[points.length - 1];
    setPoints([...points, { x: last.x + 10, y: last.y }]);
    setIsDirty(true);
  };

  const removePoint = (index: number) => {
    if (points.length <= 3) return;
    setPoints(points.filter((_, i) => i !== index));
    setIsDirty(true);
  };

  const apply = () => {
    onCommit(points);
    setIsDirty(false);
  };

  return (
    <div className="space-y-2">
       <div className="flex gap-2 text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 pl-6">
          <span className="flex-1 text-center">Easting</span>
          <span className="flex-1 text-center">Northing</span>
          <span className="w-4"></span>
       </div>
       {points.map((p, i) => (
         <div key={i} className="flex items-center gap-2 mb-2">
            <span className="text-[10px] bg-slate-200 w-4 h-4 flex items-center justify-center rounded-full flex-shrink-0">{i+1}</span>
            <CoordinateInput value={p.x} onChange={(v) => updatePoint(i, 'x', v)} placeholder="E" />
            <CoordinateInput value={p.y} onChange={(v) => updatePoint(i, 'y', v)} placeholder="N" />
            <button onClick={() => removePoint(i)} className="text-slate-400 hover:text-red-500 flex-shrink-0"><Trash2 size={14}/></button>
         </div>
       ))}
       <div className="flex flex-col gap-2 mt-2">
         <button onClick={addPoint} className="w-full py-1.5 text-xs border border-dashed border-slate-300 text-slate-500 rounded hover:bg-slate-50 flex items-center justify-center gap-1"><Plus size={14}/> Add Point</button>
         {isDirty && (
            <button onClick={apply} className="w-full py-2 text-xs bg-blue-600 text-white rounded font-bold hover:bg-blue-700 flex items-center justify-center gap-2 shadow-sm">
                Apply Coordinates
            </button>
         )}
       </div>
    </div>
  );
};

export const ControlPanel: React.FC<ControlPanelProps> = ({ params, onChange, onClearManual }) => {
  const handleChange = (key: keyof ProjectParams, value: any) => {
    onChange({ ...params, [key]: value });
  };

  return (
    <div className="h-full overflow-y-auto bg-white border-r border-slate-200 p-5 shadow-sm w-80 flex-shrink-0">
      <h2 className="text-xl font-bold text-slate-800 mb-6 flex items-center gap-2">
        <Settings2 className="text-blue-600" />
        Parameters
      </h2>

      <InputGroup label="Plot & Setbacks" icon={MapPin}>
        <div className="flex bg-slate-100 p-1 rounded-md mb-3">
          <button 
            onClick={() => handleChange('plotMode', 'dimensions')}
            className={`flex-1 py-1 text-xs font-medium rounded ${params.plotMode === 'dimensions' ? 'bg-white shadow-sm text-blue-600' : 'text-slate-500'}`}
          >Rectangular</button>
          <button 
            onClick={() => handleChange('plotMode', 'coordinates')}
            className={`flex-1 py-1 text-xs font-medium rounded ${params.plotMode === 'coordinates' ? 'bg-white shadow-sm text-blue-600' : 'text-slate-500'}`}
          >Custom Points</button>
        </div>

        {params.plotMode === 'dimensions' ? (
          <div className="space-y-2">
            <NumberInput label="Width" value={params.plotWidth} onChange={(v:any) => handleChange('plotWidth', v)} />
            <NumberInput label="Depth" value={params.plotDepth} onChange={(v:any) => handleChange('plotDepth', v)} />
          </div>
        ) : (
          <CoordinateEditor 
            initialPoints={params.plotCoordinates} 
            onCommit={(newCoords) => handleChange('plotCoordinates', newCoords)} 
          />
        )}
        <div className="mt-3 space-y-2 border-t pt-3">
          <NumberInput label="Tower Setback" value={params.setback} onChange={(v:any) => handleChange('setback', v)} step={0.5} />
          <NumberInput label="Podium Setback" value={params.podiumSetback} onChange={(v:any) => handleChange('podiumSetback', v)} step={0.5} />
          <NumberInput label="Max FAR" value={params.maxFar} onChange={(v:any) => handleChange('maxFar', v)} step={0.1} unit="" />
        </div>
      </InputGroup>

      <InputGroup label="Program Targets" icon={Building}>
        <NumberInput label="Target GFA" value={params.totalGFA} onChange={(v:any) => handleChange('totalGFA', v)} step={100} unit="m²" />
        <NumberInput label="Target Coverage" value={params.targetCoverage} onChange={(v:any) => handleChange('targetCoverage', v)} step={1} unit="%" />
        <NumberInput label="Typical Fls" value={params.minFloors} onChange={(v:any) => handleChange('minFloors', v)} unit="fl" />
      </InputGroup>

      <InputGroup label="Typology" icon={LayoutTemplate}>
        <div className="flex flex-col gap-2">
            <label className="text-sm text-slate-600">Tower Shape</label>
            <select 
                value={params.towerShape}
                onChange={(e) => handleChange('towerShape', e.target.value as TowerShape)}
                className="w-full px-2 py-1.5 border border-slate-300 rounded text-sm focus:ring-2 focus:ring-blue-500 outline-none bg-white"
            >
                <optgroup label="Manual">
                    <option value="manual">Manual Placement</option>
                </optgroup>
                <optgroup label="Standard Shapes">
                    <option value="bar-single">Linear (Single Loaded)</option>
                    <option value="bar-double">Linear (Double Loaded)</option>
                    <option value="l-shape-single">L-Shape (Single Loaded)</option>
                    <option value="l-shape-double">L-Shape (Double Loaded)</option>
                    <option value="u-shape-single">U-Shape (Single Loaded)</option>
                    <option value="u-shape-double">U-Shape (Double Loaded)</option>
                    <option value="central">Central Void (Ring)</option>
                </optgroup>
                <optgroup label="Advanced">
                    <option value="wrap-plot">Wrap Plot (Align to Site)</option>
                    <option value="wrap-plot-double">Double Wrap Plot</option>
                </optgroup>
            </select>
        </div>
        
        {params.towerShape === 'manual' && onClearManual && (
             <button onClick={onClearManual} className="mt-2 w-full py-1.5 text-xs bg-red-50 text-red-600 border border-red-200 rounded hover:bg-red-100 flex items-center justify-center gap-1">
                 <Trash2 size={12} /> Clear Manual Layout
             </button>
        )}

        {params.towerShape !== 'manual' && (
            <>
                <div className="mt-3 flex items-center justify-between">
                    <label className="text-sm text-slate-600 flex items-center gap-1 cursor-pointer">
                    <RotateCw size={14} /> Rotate Modules 45°
                    </label>
                    <input 
                        type="checkbox" 
                        checked={params.moduleRotation}
                        onChange={(e) => handleChange('moduleRotation', e.target.checked)}
                        className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                    />
                </div>

                {!params.towerShape.includes('wrap-plot') && (
                <div className="mt-3">
                    <label className="text-sm text-slate-600 flex items-center gap-1 mb-1"><Compass size={14}/> Align to Edge</label>
                    <select 
                    value={params.orientationEdge}
                    onChange={(e) => handleChange('orientationEdge', parseInt(e.target.value))}
                    className="w-full px-2 py-1 border border-slate-300 rounded text-xs"
                    >
                    <option value={-1}>None (Center)</option>
                    {params.plotCoordinates.map((_, i) => (
                        <option key={i} value={i}>Edge {i + 1}</option>
                    ))}
                    </select>
                </div>
                )}
            </>
        )}
      </InputGroup>

      <InputGroup label="Base & Podium" icon={Home}>
        <NumberInput label="Ground GFA" value={params.groundFloorGFA} onChange={(v:any) => handleChange('groundFloorGFA', v)} unit="m²" />
        <NumberInput label="Ground H" value={params.groundFloorHeight} onChange={(v:any) => handleChange('groundFloorHeight', v)} unit="m" step={0.1} />
        <NumberInput label="Podium GFA" value={params.podiumGFA} onChange={(v:any) => handleChange('podiumGFA', v)} unit="m²" />
        <NumberInput label="Podium Fls" value={params.podiumFloors} onChange={(v:any) => handleChange('podiumFloors', v)} unit="fl" />
        <NumberInput label="Podium H" value={params.podiumFloorHeight} onChange={(v:any) => handleChange('podiumFloorHeight', v)} unit="m" step={0.1} />
      </InputGroup>
      
      {params.towerShape !== 'manual' && (
        <InputGroup label="Placement" icon={Move}>
            <NumberInput label="Move X" value={params.offsetX} onChange={(v:any) => handleChange('offsetX', v)} step={0.5} />
            <NumberInput label="Move Y" value={params.offsetY} onChange={(v:any) => handleChange('offsetY', v)} step={0.5} />
        </InputGroup>
      )}

      <InputGroup label="Grid & Structure" icon={Grid3X3}>
        <NumberInput label="Grid Size" value={params.gridSize} onChange={(v:any) => handleChange('gridSize', v)} step={0.1} />
        <NumberInput label="Typical H" value={params.typicalFloorHeight} onChange={(v:any) => handleChange('typicalFloorHeight', v)} unit="m" step={0.1} />
        <NumberInput label="Module Depth" value={params.moduleDepth} onChange={(v:any) => handleChange('moduleDepth', v)} />
        <NumberInput label="Corridor Width" value={params.corridorWidth} onChange={(v:any) => handleChange('corridorWidth', v)} />
        <NumberInput label="Balcony Depth" value={params.balconyDepth} onChange={(v:any) => handleChange('balconyDepth', v)} />
      </InputGroup>
    </div>
  );
};