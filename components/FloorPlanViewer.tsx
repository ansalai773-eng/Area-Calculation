import React, { useEffect, useRef, useState, useMemo } from 'react';
import * as d3 from 'd3';
import { ProjectParams, Rect, Point, FloorStats } from '../types';
import { Box, Layout, RotateCw, PenTool, Eraser, Square, Component } from 'lucide-react';

interface FloorPlanViewerProps {
  params: ProjectParams;
  generatedLayout: Rect[];
  stats: FloorStats; 
  onManualEdit?: (rect: Rect | null, x: number, y: number) => void;
}

// Professional Architectural Palette
const COLORS = {
  core: '#64748b',       // Slate 500
  corridor: '#e2e8f0',   // Slate 200
  module: '#ffffff',     // White
  moduleStroke: '#334155', // Slate 700
  balcony: '#f1f5f9',    // Slate 100
  balconyStroke: '#94a3b8', // Slate 400
  plot: '#f8fafc',       // Slate 50
  grid: '#f1f5f9',       // Slate 100
  setback: '#ef4444',    // Red 500
};

const getLineIntersection = (p1: Point, p2: Point, p3: Point, p4: Point): Point | null => {
    const denom = (p4.y - p3.y) * (p2.x - p1.x) - (p4.x - p3.x) * (p2.y - p1.y);
    if (Math.abs(denom) < 1e-9) return null; // Parallel
    const ua = ((p4.x - p3.x) * (p1.y - p3.y) - (p4.y - p3.y) * (p1.x - p3.x)) / denom;
    const ub = ((p2.x - p1.x) * (p1.y - p3.y) - (p2.y - p1.y) * (p1.x - p3.x)) / denom;
    
    // Check if intersection is within segments with relaxed epsilon
    if (ua > 1e-6 && ua < 1 - 1e-6 && ub > 1e-6 && ub < 1 - 1e-6) {
        return {
            x: p1.x + ua * (p2.x - p1.x),
            y: p1.y + ua * (p2.y - p1.y)
        };
    }
    return null;
};

const cleanPolygon = (points: Point[]): Point[] => {
    // 1. Remove duplicate or very close points
    let clean = points.filter((p, i) => {
        const next = points[(i + 1) % points.length];
        return Math.hypot(p.x - next.x, p.y - next.y) > 1e-4;
    });

    if (clean.length < 3) return clean;

    // 2. Iteratively remove self-intersections
    let hasIntersection = true;
    let iterations = 0;
    while (hasIntersection && iterations < 50) {
        hasIntersection = false;
        iterations++;
        
        for (let i = 0; i < clean.length; i++) {
            const p1 = clean[i];
            const p2 = clean[(i + 1) % clean.length];

            for (let j = 0; j < clean.length; j++) {
                 // Check non-adjacent edges
                 if (Math.abs(i - j) <= 1) continue;
                 if (i === 0 && j === clean.length - 1) continue;
                 if (j === 0 && i === clean.length - 1) continue;
                 if (j <= i + 1) continue; 

                 const p3 = clean[j];
                 const p4 = clean[(j + 1) % clean.length];

                 const hit = getLineIntersection(p1, p2, p3, p4);
                 if (hit) {
                     const polyA = [
                         ...clean.slice(0, i + 1),
                         hit,
                         ...clean.slice(j + 1)
                     ];
                     const polyB = [
                         hit,
                         ...clean.slice(i + 1, j + 1)
                     ];

                     const areaA = Math.abs(d3.polygonArea(polyA.map(p => [p.x, p.y])));
                     const areaB = Math.abs(d3.polygonArea(polyB.map(p => [p.x, p.y])));
                     
                     clean = areaA > areaB ? polyA : polyB;
                     hasIntersection = true;
                     break; 
                 }
            }
            if (hasIntersection) break;
        }
    }
    return clean;
};

const getOffsetPolygon = (points: Point[], distance: number): Point[] => {
    if (points.length < 3) return [];
    
    const computeRaw = (dist: number): Point[] => {
        let lines = points.map((p1, i) => {
            const p2 = points[(i + 1) % points.length];
            const dx = p2.x - p1.x; const dy = p2.y - p1.y;
            const len = Math.hypot(dx, dy);
            if (len < 1e-9) return null;
            return { p1, dir: { x: dx/len, y: dy/len } };
        }).filter(l => l !== null) as any[];

        if (lines.length < 3) return [];
        const newPts: Point[] = [];
        
        for (let i = 0; i < lines.length; i++) {
            const l1 = lines[i];
            const l2 = lines[(i + 1) % lines.length];
            
            const n1 = { x: -l1.dir.y, y: l1.dir.x };
            const n2 = { x: -l2.dir.y, y: l2.dir.x };
            
            const p1_s = { x: l1.p1.x + n1.x * dist, y: l1.p1.y + n1.y * dist };
            const p2_s = { x: l2.p1.x + n2.x * dist, y: l2.p1.y + n2.y * dist };
            
            const det = l1.dir.x * (-l2.dir.y) - l1.dir.y * (-l2.dir.x);
            
            if (Math.abs(det) < 1e-4) {
                newPts.push(p1_s);
            } else {
                const dx = p2_s.x - p1_s.x;
                const dy = p2_s.y - p1_s.y;
                const t = (dx * (-l2.dir.y) - dy * (-l2.dir.x)) / det;
                newPts.push({ x: p1_s.x + t * l1.dir.x, y: p1_s.y + t * l1.dir.y });
            }
        }
        return newPts;
    };

    const areaOrig = Math.abs(d3.polygonArea(points.map(p => [p.x, p.y])));
    
    const poly1 = cleanPolygon(computeRaw(distance));
    const poly2 = cleanPolygon(computeRaw(-distance));
    
    const area1 = Math.abs(d3.polygonArea(poly1.map(p => [p.x, p.y])));
    const area2 = Math.abs(d3.polygonArea(poly2.map(p => [p.x, p.y])));

    if (area1 < areaOrig && area2 >= areaOrig) return poly1;
    if (area2 < areaOrig && area1 >= areaOrig) return poly2;
    if (area1 < areaOrig && area2 < areaOrig) return area1 > area2 ? poly1 : poly2;
    
    return [];
};

const getRectCorners = (r: Rect) => {
    const rad = r.rotation * Math.PI / 180; const cos = Math.cos(rad); const sin = Math.sin(rad);
    const dx = r.width / 2; const dy = r.height / 2;
    return [{sx:-1,sy:-1},{sx:1,sy:-1},{sx:1,sy:1},{sx:-1,sy:1}].map(({sx,sy}) => ({
        x: r.cx + (sx * dx * cos - sy * dy * sin),
        y: r.cy + (sx * dx * sin + sy * dy * cos)
    }));
};

export const FloorPlanViewer: React.FC<FloorPlanViewerProps> = ({ params, generatedLayout, stats, onManualEdit }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const contentGRef = useRef<SVGGElement>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const [viewMode, setViewMode] = useState<'2D' | '3D'>('2D');
  const [viewRotation, setViewRotation] = useState(0);

  // Manual tools state
  const [activeTool, setActiveTool] = useState<'module' | 'corridor' | 'balcony' | 'eraser'>('module');
  const [toolRotation, setToolRotation] = useState(0);

  const plotPolygon = useMemo<Point[]>(() => {
    if (params.plotMode === 'dimensions') {
        const w = params.plotWidth; const h = params.plotDepth;
        return [{ x: -w/2, y: -h/2 },{ x: w/2, y: -h/2 },{ x: w/2, y: h/2 },{ x: -w/2, y: h/2 }];
    } else return params.plotCoordinates;
  }, [params.plotMode, params.plotWidth, params.plotDepth, params.plotCoordinates]);

  const boundingBox = useMemo(() => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    
    if (generatedLayout.length === 0 && plotPolygon.length === 0) {
        return { minX: -50, minY: -50, maxX: 50, maxY: 50 };
    }

    if (viewMode === '2D') {
        generatedLayout.forEach(r => {
            minX = Math.min(minX, r.cx - Math.max(r.width, r.height));
            minY = Math.min(minY, r.cy - Math.max(r.width, r.height));
            maxX = Math.max(maxX, r.cx + Math.max(r.width, r.height));
            maxY = Math.max(maxY, r.cy + Math.max(r.width, r.height));
        });
        plotPolygon.forEach(p => {
            minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
            maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
        });
    } else {
        const h = stats.totalHeight;
        const pts = [...plotPolygon];
        const rRad = viewRotation * Math.PI / 180;
        const cosR = Math.cos(rRad); const sinR = Math.sin(rRad);
        pts.forEach(p => {
            const rx = p.x * cosR - p.y * sinR; const ry = p.x * sinR + p.y * cosR;
            const x0 = (rx - ry) * 0.866; const y0 = (rx + ry) * 0.5;
            minX = Math.min(minX, x0, x0); minY = Math.min(minY, y0, y0 - h);
            maxX = Math.max(maxX, x0, x0); maxY = Math.max(maxY, y0, y0 - h);
        });
        
        generatedLayout.forEach(r => {
             const pts = getRectCorners(r);
             pts.forEach(p => {
                const rx = p.x * cosR - p.y * sinR; const ry = p.x * sinR + p.y * cosR;
                const x0 = (rx - ry) * 0.866; const y0 = (rx + ry) * 0.5;
                minX = Math.min(minX, x0); minY = Math.min(minY, y0 - h);
                maxX = Math.max(maxX, x0); maxY = Math.max(maxY, y0);
             });
        });
    }
    
    if (minX === Infinity) return { minX: -50, minY: -50, maxX: 50, maxY: 50 };
    return { minX: minX - 10, minY: minY - 10, maxX: maxX + 10, maxY: maxY + 10 };
  }, [generatedLayout, plotPolygon, viewMode, stats.totalHeight, viewRotation]);

  useEffect(() => {
    if (!svgRef.current || !contentGRef.current) return;
    const svg = d3.select(svgRef.current);
    const zoom = d3.zoom<SVGSVGElement, unknown>().scaleExtent([0.1, 10]).on("zoom", (event) => {
         d3.select(contentGRef.current).attr("transform", event.transform);
      });
    svg.call(zoom);
    zoomBehaviorRef.current = zoom;
    svg.on("dblclick.zoom", null);
  }, []);

  const fitToView = () => {
    if (!svgRef.current || !zoomBehaviorRef.current || !containerRef.current) return;
    const width = containerRef.current.clientWidth; const height = containerRef.current.clientHeight;
    if (width === 0 || height === 0) return;
    
    const bWidth = boundingBox.maxX - boundingBox.minX; const bHeight = boundingBox.maxY - boundingBox.minY;
    if (bWidth <= 0 || bHeight <= 0) return;

    const cx = (boundingBox.minX + boundingBox.maxX) / 2; const cy = (boundingBox.minY + boundingBox.maxY) / 2;
    const scale = Math.min((width - 60) / bWidth, (height - 60) / bHeight);
    const transform = d3.zoomIdentity.translate(width / 2, height / 2).scale(scale).translate(-cx, -cy);
    d3.select(svgRef.current).transition().duration(750).call(zoomBehaviorRef.current.transform, transform);
  };

  useEffect(() => { setTimeout(fitToView, 100); }, [viewMode, boundingBox]);

  useEffect(() => {
    if (!contentGRef.current) return;
    const g = d3.select(contentGRef.current); g.selectAll("*").remove();
    if (viewMode === '2D') render2D(g); else render3D(g);
  }, [params, generatedLayout, boundingBox, plotPolygon, viewMode, stats, viewRotation, activeTool, toolRotation, onManualEdit]); 

  const render2D = (g: any) => {
    // Background Grid
    const gridG = g.append("g").attr("class", "grid-layer");
    const gridS = params.gridSize;
    
    for (let x = Math.floor(boundingBox.minX/gridS)*gridS; x <= boundingBox.maxX; x += gridS) {
        gridG.append("line")
            .attr("x1", x).attr("y1", boundingBox.minY).attr("x2", x).attr("y2", boundingBox.maxY)
            .attr("stroke", COLORS.grid).attr("stroke-width", 1)
            .attr("vector-effect", "non-scaling-stroke");
    }
    for (let y = Math.floor(boundingBox.minY/gridS)*gridS; y <= boundingBox.maxY; y += gridS) {
        gridG.append("line")
            .attr("x1", boundingBox.minX).attr("y1", y).attr("x2", boundingBox.maxX).attr("y2", y)
            .attr("stroke", COLORS.grid).attr("stroke-width", 1)
            .attr("vector-effect", "non-scaling-stroke");
    }

    // Interactive Layer for Manual Edit
    if (onManualEdit && viewMode === '2D') {
        const bgRect = g.append("rect")
            .attr("x", boundingBox.minX - 500)
            .attr("y", boundingBox.minY - 500)
            .attr("width", boundingBox.maxX - boundingBox.minX + 1000)
            .attr("height", boundingBox.maxY - boundingBox.minY + 1000)
            .attr("fill", "transparent")
            .attr("cursor", activeTool === 'eraser' ? "not-allowed" : "crosshair");

        bgRect.on("click", (event: any) => {
            const [x, y] = d3.pointer(event, contentGRef.current);
            // Snap to center of grid cell
            const gx = Math.floor(x / params.gridSize);
            const gy = Math.floor(y / params.gridSize);
            const cx = gx * params.gridSize + params.gridSize/2;
            const cy = gy * params.gridSize + params.gridSize/2;
            
            if (activeTool === 'eraser') {
                onManualEdit(null, x, y);
            } else {
                let w = params.gridSize;
                let h = params.gridSize;
                let type: any = activeTool;
                
                // Set dimensions based on tool
                if (activeTool === 'module') {
                   w = params.gridSize;
                   h = params.moduleDepth;
                } else if (activeTool === 'corridor') {
                   w = params.gridSize;
                   h = params.corridorWidth;
                } else if (activeTool === 'balcony') {
                   w = params.gridSize;
                   h = params.balconyDepth;
                }
                
                // Swap for rotation
                if (toolRotation === 90 || toolRotation === 270) {
                    const temp = w; w = h; h = temp;
                }
                
                const rect: Rect = {
                    cx, cy, width: w, height: h, rotation: 0, type
                };
                onManualEdit(rect, cx, cy);
            }
        });
    }

    // Plot Lines
    if (plotPolygon.length > 0) {
        const line = d3.line<Point>().x(d => d.x).y(d => d.y);
        
        // Fill
        g.append("path")
            .datum([...plotPolygon, plotPolygon[0]])
            .attr("d", line)
            .attr("fill", COLORS.plot)
            .attr("fill-opacity", 0.5)
            .attr("pointer-events", "none"); // Let clicks pass through if manual editing

        // Border
        g.append("path")
            .datum([...plotPolygon, plotPolygon[0]])
            .attr("d", line)
            .attr("fill", "none")
            .attr("stroke", "#cbd5e1")
            .attr("stroke-width", 2)
            .attr("stroke-dasharray", "4,4")
            .attr("vector-effect", "non-scaling-stroke")
            .attr("pointer-events", "none");
        
        // Setback
        if (params.setback > 0) {
            const setbackPoly = getOffsetPolygon(plotPolygon, params.setback);
            if (setbackPoly.length > 0) {
                g.append("path")
                    .datum([...setbackPoly, setbackPoly[0]])
                    .attr("d", line)
                    .attr("fill", "none")
                    .attr("stroke", COLORS.setback)
                    .attr("stroke-width", 1)
                    .attr("stroke-dasharray", "4,4")
                    .attr("vector-effect", "non-scaling-stroke")
                    .attr("pointer-events", "none");
            }
        }
    }
    
    // Layout
    const layoutG = g.append("g").attr("pointer-events", "none");
    
    // Corridors
    generatedLayout.filter(r => r.type === 'corridor').forEach(rect => {
        layoutG.append("rect")
            .attr("x", -rect.width/2).attr("y", -rect.height/2)
            .attr("width", rect.width).attr("height", rect.height)
            .attr("fill", COLORS.corridor)
            .attr("stroke", "#94a3b8")
            .attr("stroke-width", 1)
            .attr("vector-effect", "non-scaling-stroke")
            .attr("transform", `translate(${rect.cx}, ${rect.cy}) rotate(${rect.rotation})`);
    });

    // Modules
    generatedLayout.filter(r => r.type === 'module').forEach(rect => {
        layoutG.append("rect")
            .attr("x", -rect.width/2).attr("y", -rect.height/2)
            .attr("width", rect.width).attr("height", rect.height)
            .attr("fill", COLORS.module)
            .attr("stroke", COLORS.moduleStroke) 
            .attr("stroke-width", 1.5)
            .attr("vector-effect", "non-scaling-stroke")
            .attr("transform", `translate(${rect.cx}, ${rect.cy}) rotate(${rect.rotation})`);
    });

    // Balconies
    generatedLayout.filter(r => r.type === 'balcony').forEach(rect => {
        layoutG.append("rect")
            .attr("x", -rect.width/2).attr("y", -rect.height/2)
            .attr("width", rect.width).attr("height", rect.height)
            .attr("fill", COLORS.balcony)
            .attr("stroke", COLORS.balconyStroke) 
            .attr("stroke-width", 1)
            .attr("vector-effect", "non-scaling-stroke")
            .attr("transform", `translate(${rect.cx}, ${rect.cy}) rotate(${rect.rotation})`);
    });
  };

  const render3D = (g: any) => {
      const cos30 = Math.cos(Math.PI/6); const sin30 = Math.sin(Math.PI/6);
      const rRad = viewRotation * Math.PI / 180;
      const cosR = Math.cos(rRad); const sinR = Math.sin(rRad);
      const toIso = (x: number, y: number, z: number) => {
          const rx = x * cosR - y * sinR; 
          const ry = x * sinR + y * cosR;
          return { x: (rx - ry) * cos30, y: (rx + ry) * sin30 - z };
      };
      const line = d3.line<any>().x(d=>d.x).y(d=>d.y);
      const isoPlot = plotPolygon.map(p => toIso(p.x, p.y, 0));
      
      g.append("path").datum([...isoPlot, isoPlot[0]]).attr("d", line)
        .attr("fill", COLORS.plot)
        .attr("stroke", "#cbd5e1")
        .attr("stroke-width", 1)
        .attr("vector-effect", "non-scaling-stroke");
      
      const layoutCorners = generatedLayout.map(r => ({ type: r.type, corners: getRectCorners(r) }));
      const baseHeight = params.groundFloorHeight + (params.podiumFloors * params.podiumFloorHeight);
      const floorsToDraw = Math.min(stats.numFloors, 50); 
      for(let f=0; f<floorsToDraw; f++) {
          const z = baseHeight + f * params.typicalFloorHeight;
          layoutCorners.forEach(item => {
              const tops = item.corners.map(c => toIso(c.x, c.y, z + params.typicalFloorHeight));
              
              let color = COLORS.module;
              let stroke = COLORS.moduleStroke;
              if (item.type === 'corridor') { color = COLORS.corridor; stroke = "#94a3b8"; }
              if (item.type === 'balcony') { color = COLORS.balcony; stroke = COLORS.balconyStroke; }
              
              g.append("path").datum([...tops, tops[0]]).attr("d", line)
                .attr("fill", color)
                .attr("stroke", stroke)
                .attr("stroke-width", 0.5)
                .attr("vector-effect", "non-scaling-stroke");
          });
      }
  };

  return (
    <div ref={containerRef} className="flex-1 bg-slate-50 relative overflow-hidden h-full">
       <div className="absolute top-4 right-6 flex bg-white rounded-md shadow-sm border border-slate-200 overflow-hidden z-10">
          <button onClick={() => setViewMode('2D')} className={`px-3 py-1.5 text-xs font-medium flex items-center gap-1 ${viewMode === '2D' ? 'bg-blue-50 text-blue-700' : 'text-slate-600'}`}><Layout size={14} /> Plan</button>
          <button onClick={() => setViewMode('3D')} className={`px-3 py-1.5 text-xs font-medium flex items-center gap-1 ${viewMode === '3D' ? 'bg-blue-50 text-blue-700' : 'text-slate-600'}`}><Box size={14} /> Massing</button>
       </div>

       {/* Manual Tools */}
       {onManualEdit && viewMode === '2D' && (
           <div className="absolute top-16 right-6 flex flex-col gap-1 bg-white p-1 rounded-md shadow-sm border border-slate-200 z-10">
               <button onClick={() => setActiveTool('module')} className={`p-2 rounded hover:bg-slate-100 ${activeTool === 'module' ? 'bg-blue-100 text-blue-700' : 'text-slate-600'}`} title="Place Module"><Component size={18} /></button>
               <button onClick={() => setActiveTool('corridor')} className={`p-2 rounded hover:bg-slate-100 ${activeTool === 'corridor' ? 'bg-blue-100 text-blue-700' : 'text-slate-600'}`} title="Place Corridor"><Square size={18} /></button>
               <button onClick={() => setActiveTool('balcony')} className={`p-2 rounded hover:bg-slate-100 ${activeTool === 'balcony' ? 'bg-blue-100 text-blue-700' : 'text-slate-600'}`} title="Place Balcony"><Layout size={18} /></button>
               <div className="h-px bg-slate-200 my-1"></div>
               <button onClick={() => setToolRotation(r => (r === 0 ? 90 : 0))} className={`p-2 rounded hover:bg-slate-100 text-slate-600`} title="Rotate 90°">
                   <RotateCw size={18} className={`transition-transform ${toolRotation === 90 ? 'rotate-90' : ''}`} />
               </button>
               <div className="h-px bg-slate-200 my-1"></div>
               <button onClick={() => setActiveTool('eraser')} className={`p-2 rounded hover:bg-slate-100 ${activeTool === 'eraser' ? 'bg-red-100 text-red-700' : 'text-slate-600'}`} title="Erase"><Eraser size={18} /></button>
           </div>
       )}

       {viewMode === '3D' && (
           <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 bg-white px-4 py-2 rounded-full shadow-lg border border-slate-200 z-10">
               <RotateCw size={16} className="text-slate-500" />
               <input type="range" min="0" max="360" value={viewRotation} onChange={(e) => setViewRotation(parseInt(e.target.value))} className="w-48 accent-blue-600" />
               <span className="text-xs font-mono text-slate-500">{viewRotation}°</span>
           </div>
       )}
      <svg ref={svgRef} className="w-full h-full block cursor-grab active:cursor-grabbing"><g ref={contentGRef} /></svg>
    </div>
  );
};