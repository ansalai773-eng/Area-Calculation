import React, { useState, useMemo, useEffect } from 'react';
import { ControlPanel } from './components/ControlPanel';
import { FloorPlanViewer } from './components/FloorPlanViewer';
import { StatsPanel } from './components/StatsPanel';
import { ProjectParams, FloorStats, Rect, AnalysisStatus, Point } from './types';
import * as d3 from 'd3';
import { analyzeArchitecture } from './services/geminiService';

const DEFAULT_PARAMS: ProjectParams = {
  plotMode: 'dimensions',
  plotWidth: 80,
  plotDepth: 80,
  plotCoordinates: [{x:0, y:0}, {x:80, y:0}, {x:80, y:80}, {x:0, y:80}],
  maxFar: 8.0,
  totalGFA: 51200, 
  minFloors: 20,
  targetCoverage: 40,
  groundFloorGFA: 500,
  podiumGFA: 2000,
  podiumFloors: 3,
  groundFloorHeight: 5.0,
  podiumFloorHeight: 4.0,
  typicalFloorHeight: 3.5,
  setback: 6.0,
  podiumSetback: 3.0,
  towerShape: 'central',
  orientationEdge: -1,
  moduleRotation: false,
  offsetX: 0,
  offsetY: 0,
  gridSize: 8.0,
  moduleDepth: 10,
  corridorWidth: 2.0,
  balconyDepth: 2.0,
  cornerModule: 'default'
};

const JOIN_EPSILON = 0.05;

const getLineIntersection = (p1: Point, p2: Point, p3: Point, p4: Point): Point | null => {
    const denom = (p4.y - p3.y) * (p2.x - p1.x) - (p4.x - p3.x) * (p2.y - p1.y);
    if (Math.abs(denom) < 1e-9) return null;
    const ua = ((p4.x - p3.x) * (p1.y - p3.y) - (p4.y - p3.y) * (p1.x - p3.x)) / denom;
    const ub = ((p2.x - p1.x) * (p1.y - p3.y) - (p2.y - p1.y) * (p1.x - p3.x)) / denom;
    if (ua > 1e-6 && ua < 1 - 1e-6 && ub > 1e-6 && ub < 1 - 1e-6) {
        return {
            x: p1.x + ua * (p2.x - p1.x),
            y: p1.y + ua * (p2.y - p1.y)
        };
    }
    return null;
};

const cleanPolygon = (points: Point[]): Point[] => {
    // Basic deduplication only for stability
    let clean = points.filter((p, i) => {
        const next = points[(i + 1) % points.length];
        return Math.hypot(p.x - next.x, p.y - next.y) > 0.01;
    });
    if (clean.length < 3) return clean;
    return clean;
};

const getOffsetPolygon = (points: Point[], distance: number): Point[] => {
    if (points.length < 3) return [];
    
    // Robust offset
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
    
    // If calculation fails, return empty
    if (poly1.length < 3 && poly2.length < 3) return [];

    const area1 = Math.abs(d3.polygonArea(poly1.map(p => [p.x, p.y])));
    const area2 = Math.abs(d3.polygonArea(poly2.map(p => [p.x, p.y])));

    // Return smaller polygon (setback shrinks)
    if (area1 < areaOrig && area1 > 0) return poly1;
    if (area2 < areaOrig && area2 > 0) return poly2;
    // Fallback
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

const checkOverlap = (r1: Rect, r2: Rect) => {
    const eps = 0.1;
    const r1s = { ...r1, width: Math.max(0.1, r1.width - eps), height: Math.max(0.1, r1.height - eps) };
    const r2s = { ...r2, width: Math.max(0.1, r2.width - eps), height: Math.max(0.1, r2.height - eps) };
    
    const corners1 = getRectCorners(r1s);
    const corners2 = getRectCorners(r2s);
    const poly1 = corners1.map(p => [p.x, p.y] as [number, number]);
    const poly2 = corners2.map(p => [p.x, p.y] as [number, number]);
    for(const p of corners1) if(d3.polygonContains(poly2, [p.x, p.y])) return true;
    for(const p of corners2) if(d3.polygonContains(poly1, [p.x, p.y])) return true;
    for(let i=0; i<4; i++){
        const a1 = corners1[i], a2 = corners1[(i+1)%4];
        for(let j=0; j<4; j++){
            const b1 = corners2[j], b2 = corners2[(j+1)%4];
            if(getLineIntersection(a1, a2, b1, b2)) return true;
        }
    }
    return false;
};

function App() {
  const [params, setParams] = useState<ProjectParams>(DEFAULT_PARAMS);
  const [analysisStatus, setAnalysisStatus] = useState<AnalysisStatus>(AnalysisStatus.IDLE);
  const [analysisResult, setAnalysisResult] = useState<string | null>(null);
  const [manualRects, setManualRects] = useState<Rect[]>([]);

  useEffect(() => {
    let plotPoints = params.plotMode === 'dimensions' 
        ? [{x:0, y:0}, {x:params.plotWidth, y:0}, {x:params.plotWidth, y:params.plotDepth}, {x:0, y:params.plotDepth}]
        : params.plotCoordinates;
    const area = Math.abs(d3.polygonArea(plotPoints.map(p => [p.x, p.y])));
    const newTotalGFA = area * params.maxFar;
    if (Math.abs(newTotalGFA - params.totalGFA) > 1.0) {
        setParams(prev => ({ ...prev, totalGFA: newTotalGFA }));
    }
  }, [params.plotWidth, params.plotDepth, params.plotCoordinates, params.plotMode, params.maxFar]);

  const handleManualEdit = (rect: Rect | null, x: number, y: number) => {
      // If rect is null, it means delete at x,y
      // If rect is provided, add it
      if (rect) {
          // Check overlap with existing manually placed modules?
          // For now, allow overlapping or just push.
          // Let's remove any existing module at exact same location to avoid duplicates
          setManualRects(prev => {
              const filtered = prev.filter(r => Math.hypot(r.cx - rect.cx, r.cy - rect.cy) > 0.1);
              return [...filtered, rect];
          });
      } else {
          // Delete
           setManualRects(prev => prev.filter(r => {
               // Check if x,y is inside r
               const corners = getRectCorners(r);
               return !d3.polygonContains(corners.map(c => [c.x, c.y] as [number, number]), [x, y]);
           }));
      }
  };

  const layoutData = useMemo(() => {
    const { 
      gridSize, moduleDepth, corridorWidth, balconyDepth, towerShape, totalGFA, 
      minFloors, plotMode, plotWidth, plotDepth, plotCoordinates, setback, maxFar,
      orientationEdge, moduleRotation, offsetX, offsetY, groundFloorGFA, podiumFloors, targetCoverage
    } = params;

    let plotPoints = plotMode === 'dimensions' 
        ? [{x:-plotWidth/2, y:-plotDepth/2}, {x:plotWidth/2, y:-plotDepth/2}, {x:plotWidth/2, y:plotDepth/2}, {x:-plotWidth/2, y:plotDepth/2}]
        : plotCoordinates;
    const plotPoly = plotPoints.map(p => [p.x, p.y] as [number, number]);
    const plotCentroid = d3.polygonCentroid(plotPoly);
    const plotArea = Math.abs(d3.polygonArea(plotPoly));
    const maxAllowableGFA = plotArea * maxFar;

    const podiumFootprint = plotArea * (targetCoverage / 100);
    const calculatedPodiumGFA = podiumFootprint * podiumFloors;
    
    // GFA Limit Logic
    const effectiveTowerTarget = Math.max(0, (plotArea * maxFar) - groundFloorGFA);
    
    const checkSetbackPoly = getOffsetPolygon(plotPoints, Math.max(0, setback - 0.2)); 

    const towerFloors = Math.max(1, minFloors);
    
    const generateLayout = (): { rects: Rect[] } => {
        if (towerShape === 'manual') {
            return { rects: manualRects };
        }

        const rects: Rect[] = [];
        let currentSellableArea = 0;
        
        const checkLimit = (extraArea: number) => {
             if (effectiveTowerTarget <= 0) return false;
             return (currentSellableArea + extraArea) * towerFloors <= effectiveTowerTarget * 1.05; // 5% tolerance
        };
        
        const addMod = (x:number, y:number, w:number, h:number, face:string, checkOverlapArr?: Rect[]) => {
            const area = w * h;
            if (!checkLimit(area)) return false;
            
            const r: Rect = { cx: x+w/2, cy: y+h/2, width: w, height: h, rotation: 0, type: 'module' };
            if (checkOverlapArr) {
                if (checkOverlapArr.some(existing => checkOverlap(existing, r))) return false;
            }
            rects.push(r);
            currentSellableArea += area;

            if (balconyDepth > 0) {
                let bx=x, by=y, bw=w, bh=h;
                if (face === 'N') { bh = balconyDepth; by = y - bh; }
                else if (face === 'S') { bh = balconyDepth; by = y + h; }
                else if (face === 'E') { bw = balconyDepth; bx = x + w; }
                else if (face === 'W') { bw = balconyDepth; bx = x - bw; }
                
                let bw2 = bw, bh2 = bh;
                if (face === 'N' || face === 'S') bw2 += JOIN_EPSILON * 2;
                else bh2 += JOIN_EPSILON * 2;
                
                rects.push({ cx: bx+bw/2, cy: by+bh/2, width: bw2, height: bh2, rotation: 0, type: 'balcony' });
            }
            return true;
        };

        const addCorrSeg = (x:number, y:number, w:number, h:number) => {
          rects.push({ cx: x+w/2, cy: y+h/2, width: w, height: h, rotation: 0, type: 'corridor' });
        };
        
        const addSlabFiller = (x:number, y:number, w:number, h:number) => {
             rects.push({ cx: x+w/2, cy: y+h/2, width: w, height: h, rotation: 0, type: 'corridor' }); 
        };

        const maxPotentialN = 1000; 

        if (towerShape === 'bar-single') {
            let targetN = 1;
            const moduleArea = gridSize * moduleDepth;
            for (let i = 1; i < 800; i++) {
                if (i * moduleArea * towerFloors > effectiveTowerTarget) { targetN = Math.max(1, i-1); break; }
                targetN = i;
            }
            const width = targetN * gridSize; const startX = -width / 2;
            for(let i=0; i<targetN; i++) {
                addMod(startX + i*gridSize, -moduleDepth, gridSize, moduleDepth, 'N');
                addCorrSeg(startX + i*gridSize - JOIN_EPSILON, 0, gridSize + 2*JOIN_EPSILON, corridorWidth);
            }

        } else if (towerShape === 'bar-double' || (towerShape as any) === 'bar-tower') { 
            let targetN = 1;
            const moduleArea = gridSize * moduleDepth * 2; 
            for (let i = 1; i < 800; i++) {
                if (i * moduleArea * towerFloors > effectiveTowerTarget) { targetN = Math.max(1, i-1); break; }
                targetN = i;
            }
            const width = targetN * gridSize; const startX = -width / 2;
            for(let i=0; i<targetN; i++) {
                addMod(startX + i*gridSize, -corridorWidth/2 - moduleDepth, gridSize, moduleDepth, 'N');
                addCorrSeg(startX + i*gridSize - JOIN_EPSILON, -corridorWidth/2, gridSize + 2*JOIN_EPSILON, corridorWidth);
                addMod(startX + i*gridSize, corridorWidth/2, gridSize, moduleDepth, 'S');
            }

        } else if (towerShape === 'l-shape-single') {
            const cw = corridorWidth; const md = moduleDepth;
            addSlabFiller(0, 0, cw, cw); 
            // Corner Mod (NW of corridor intersection)
            addMod(-md, -md, md, md, 'N');

            for(let i=0; i<maxPotentialN; i++) {
                 let active = false;
                 // Horizontal Wing (Extending East)
                 const xRight = cw + i*gridSize;
                 if (checkLimit(gridSize*md)) {
                     addMod(xRight, -md, gridSize, md, 'N'); // Mod North
                     addCorrSeg(xRight - JOIN_EPSILON, 0, gridSize + 2*JOIN_EPSILON, cw); // Corr South (Inner)
                     active = true;
                 }
                 // Vertical Wing (Extending South)
                 const yDown = cw + i*gridSize;
                 if (checkLimit(gridSize*md)) {
                     addMod(-md, yDown, md, gridSize, 'W'); // Mod West
                     addCorrSeg(0, yDown - JOIN_EPSILON, cw, gridSize + 2*JOIN_EPSILON); // Corr East (Inner)
                     active = true;
                 }
                 if (!active) break;
            }

        } else if (towerShape === 'l-shape-double') {
            const cw = corridorWidth; const md = moduleDepth;
            addCorrSeg(-cw/2 - JOIN_EPSILON, -cw/2 - JOIN_EPSILON, cw + 2*JOIN_EPSILON, cw + 2*JOIN_EPSILON);
            
            for(let i=0; i<maxPotentialN; i++) {
                let active = false;
                const dist = cw/2 + i*gridSize;
                
                // Horizontal Leg (Right)
                if(checkLimit(gridSize*md * 2)) {
                   addMod(dist, -cw/2 - md, gridSize, md, 'N');
                   addCorrSeg(dist - JOIN_EPSILON, -cw/2, gridSize + 2*JOIN_EPSILON, cw);
                   addMod(dist, cw/2, gridSize, md, 'S');
                   active = true;
                }
                
                // Vertical Leg (Down)
                if(checkLimit(gridSize*md * 2)) {
                   addMod(-cw/2 - md, dist, md, gridSize, 'W');
                   addCorrSeg(-cw/2, dist - JOIN_EPSILON, cw, gridSize + 2*JOIN_EPSILON);
                   addMod(cw/2, dist, md, gridSize, 'E');
                   active = true;
                }
                if(!active) break;
            }

        } else if (towerShape === 'central' || towerShape === 'u-shape-single' || towerShape === 'u-shape-double') {
            const isU = towerShape.startsWith('u-shape');
            const isDouble = towerShape.includes('double');
            
            const cw = corridorWidth; const md = moduleDepth;
            const sideLen = Math.max(3, Math.ceil(Math.sqrt(Math.max(1, effectiveTowerTarget) / (md*gridSize*towerFloors))/4) + 1);
            const voidS = (sideLen/2)*gridSize;
            
            const corners = [
                {x: -voidS-cw, y: -voidS-cw}, // TL
                {x: voidS, y: -voidS-cw},     // TR
                {x: voidS, y: voidS},         // BR
                {x: -voidS-cw, y: voidS}      // BL
            ];
            
            // Top Wing
            for(let i=0; i<sideLen; i++) {
                const x = (i-sideLen/2)*gridSize;
                const yBase = -voidS-cw;
                // Single: Modules Outer (N), Corridor Inner (S)
                if(checkLimit(gridSize*md)) {
                    addMod(x, yBase-md, gridSize, md, 'N');
                    addCorrSeg(x-JOIN_EPSILON, yBase, gridSize+2*JOIN_EPSILON, cw);
                }
                if(isDouble && checkLimit(gridSize*md)) {
                     addMod(x, yBase+cw, gridSize, md, 'S');
                }
            }
            
            // Bottom Wing (Skip if U-Shape)
            if (!isU) {
                for(let i=0; i<sideLen; i++) {
                    const x = (i-sideLen/2)*gridSize;
                    const yBase = voidS;
                    // Single: Modules Outer (S), Corridor Inner (N)
                    if(checkLimit(gridSize*md)) {
                        addMod(x, yBase+cw, gridSize, md, 'S');
                        addCorrSeg(x-JOIN_EPSILON, yBase, gridSize+2*JOIN_EPSILON, cw);
                    }
                    if(isDouble && checkLimit(gridSize*md)) {
                        addMod(x, yBase-md, gridSize, md, 'N');
                    }
                }
            }

            // Right Wing
            for(let i=0; i<sideLen; i++) {
                const y = (i-sideLen/2)*gridSize;
                const xBase = voidS;
                // Single: Modules Outer (E), Corridor Inner (W)
                if(checkLimit(gridSize*md)) {
                    addMod(xBase+cw, y, md, gridSize, 'E');
                    addCorrSeg(xBase, y-JOIN_EPSILON, cw, gridSize+2*JOIN_EPSILON);
                }
                if(isDouble && checkLimit(gridSize*md)) {
                    addMod(xBase-md, y, md, gridSize, 'W');
                }
            }

            // Left Wing
            for(let i=0; i<sideLen; i++) {
                const y = (i-sideLen/2)*gridSize;
                const xBase = -voidS-cw;
                // Single: Modules Outer (W), Corridor Inner (E)
                if(checkLimit(gridSize*md)) {
                    addMod(xBase-md, y, md, gridSize, 'W');
                    addCorrSeg(xBase, y-JOIN_EPSILON, cw, gridSize+2*JOIN_EPSILON);
                }
                if(isDouble && checkLimit(gridSize*md)) {
                    addMod(xBase+cw, y, md, gridSize, 'E');
                }
            }
            
            // Corner Fillers
            addSlabFiller(corners[0].x, corners[0].y, cw, cw); // TL
            addSlabFiller(corners[1].x, corners[1].y, cw, cw); // TR
            if (!isU) {
                addSlabFiller(corners[3].x, corners[3].y, cw, cw); // BL
                addSlabFiller(corners[2].x, corners[2].y, cw, cw); // BR
            }
            
        } else if (towerShape.includes('wrap-plot')) {
             const isDouble = towerShape.includes('double');
             const cw = corridorWidth; const md = moduleDepth;
             const outerModPoly = getOffsetPolygon(plotPoints, setback + balconyDepth);
             
             if (outerModPoly.length >= 3) {
                 for(let i=0; i<outerModPoly.length; i++) {
                     const p1 = outerModPoly[i];
                     const p2 = outerModPoly[(i+1)%outerModPoly.length];
                     const dx = p2.x - p1.x; const dy = p2.y - p1.y;
                     const len = Math.hypot(dx, dy);
                     const angle = Math.atan2(dy, dx) * 180 / Math.PI;
                     const count = Math.floor(len / gridSize);
                     const nx = -dy/len; const ny = dx/len; // Normal Inward if CCW
                     
                     for(let k=0; k<count; k++) {
                         const t = (k + 0.5) * gridSize;
                         const mx = p1.x + (dx/len)*t;
                         const my = p1.y + (dy/len)*t;
                         const rot = angle;
                         
                         const inwardX = nx; const inwardY = ny; 
                         
                         if(checkLimit(gridSize*md)) {
                            // 1. Outer Module (Starts at edge)
                            const modCx = mx + inwardX * (md/2);
                            const modCy = my + inwardY * (md/2);
                            const rMod: Rect = { cx: modCx, cy: modCy, width: gridSize, height: md, rotation: rot, type: 'module' };
                            
                            // For Wrap Plot we DO check overlap because angles might clash
                            if (!checkOverlapArr(rects, rMod)) {
                                rects.push(rMod);
                                currentSellableArea += gridSize*md;
                                if (balconyDepth > 0) {
                                    const balCx = mx - inwardX * (balconyDepth/2);
                                    const balCy = my - inwardY * (balconyDepth/2);
                                    rects.push({ cx: balCx, cy: balCy, width: gridSize + JOIN_EPSILON, height: balconyDepth, rotation: rot, type: 'balcony' });
                                }
                                
                                // 2. Corridor
                                const corrCx = mx + inwardX * (md + cw/2);
                                const corrCy = my + inwardY * (md + cw/2);
                                const rCorr: Rect = { cx: corrCx, cy: corrCy, width: gridSize + JOIN_EPSILON, height: cw, rotation: rot, type: 'corridor' };
                                if(!checkOverlapArr(rects, rCorr)) rects.push(rCorr);
                                
                                // 3. Inner Module
                                if (isDouble && checkLimit(gridSize*md)) {
                                    const inModCx = mx + inwardX * (md + cw + md/2);
                                    const inModCy = my + inwardY * (md + cw + md/2);
                                    const rInMod: Rect = { cx: inModCx, cy: inModCy, width: gridSize, height: md, rotation: rot, type: 'module' };
                                    if(!checkOverlapArr(rects, rInMod)) {
                                        rects.push(rInMod);
                                        currentSellableArea += gridSize*md;
                                    }
                                }
                            }
                         }
                     }
                 }
             }
        }
        
        return { rects };
    };

    const { rects: rawLayout } = generateLayout();
    
    // Process layout for Offset/Rotation/Global alignment
    // SKIP this step for Manual mode so what you see is what you clicked
    if (towerShape === 'manual') {
        const constrainedModuleCount = rawLayout.filter(r => r.type === 'module').length;
        return { 
            rects: rawLayout, 
            moduleCount: constrainedModuleCount, 
            plotPoly, 
            maxAllowableGFA, 
            plotArea,
            fitsInPlot: true,
            podiumGFA: calculatedPodiumGFA 
        };
    }

    const baseRot = orientationEdge >= 0 ? Math.atan2(plotPoly[(orientationEdge+1)%plotPoly.length][1]-plotPoly[orientationEdge][1], plotPoly[(orientationEdge+1)%plotPoly.length][0]-plotPoly[orientationEdge][0])*180/Math.PI : 0;
    const globalRotationOffset = (!params.towerShape.includes('wrap-plot') && moduleRotation) ? 45 : 0;

    const processedLayout = rawLayout.map(r => {
        const rad = baseRot * Math.PI / 180;
        const rx = r.cx * Math.cos(rad) - r.cy * Math.sin(rad);
        const ry = r.cx * Math.sin(rad) + r.cy * Math.cos(rad);
        let finalX = rx;
        let finalY = ry;
        if (!params.towerShape.includes('wrap-plot')) {
             finalX += plotCentroid[0];
             finalY += plotCentroid[1];
        }
        finalX += offsetX;
        finalY += offsetY;

        if (globalRotationOffset !== 0) {
             const cx = plotCentroid[0] + offsetX;
             const cy = plotCentroid[1] + offsetY;
             const dx = finalX - cx;
             const dy = finalY - cy;
             const gRad = globalRotationOffset * Math.PI / 180;
             finalX = cx + dx * Math.cos(gRad) - dy * Math.sin(gRad);
             finalY = cy + dx * Math.sin(gRad) + dy * Math.cos(gRad);
        }

        return { ...r, cx: finalX, cy: finalY, rotation: r.rotation + baseRot + globalRotationOffset };
    });

    // Permissive setback filter: Only filter if polygon is valid.
    const filteredLayout = processedLayout.filter(r => {
         if (checkSetbackPoly.length < 3) return true; 
         const corners = getRectCorners(r);
         const poly = checkSetbackPoly.map(p => [p.x, p.y] as [number, number]);
         return corners.every(c => d3.polygonContains(poly, [c.x, c.y]));
    });

    const constrainedModuleCount = filteredLayout.filter(r => r.type === 'module').length;

    return { 
        rects: filteredLayout, 
        moduleCount: constrainedModuleCount, 
        plotPoly, 
        maxAllowableGFA, 
        plotArea,
        fitsInPlot: true,
        podiumGFA: calculatedPodiumGFA 
    };
  }, [params, manualRects]);

  const stats = useMemo<FloorStats>(() => {
    const { rects, plotArea, fitsInPlot, maxAllowableGFA, podiumGFA } = layoutData;
    let corridorArea = 0, sellableArea = 0;
    rects.forEach(r => {
        const a = r.width * r.height;
        if (r.type === 'corridor') corridorArea += a;
        if (r.type === 'module') sellableArea += a;
    });
    const typicalFloorArea = corridorArea + sellableArea;
    const totalTowerGFA = typicalFloorArea * params.minFloors;
    // GFA Definition: Tower + Ground. Compliance checked against Limit.
    const totalGFA = totalTowerGFA + params.groundFloorGFA; 
    
    const totalHeight = params.groundFloorHeight + (params.podiumFloors * params.podiumFloorHeight) + (params.minFloors * params.typicalFloorHeight);

    return {
        floorArea: typicalFloorArea,
        corridorArea,
        sellableArea,
        efficiency: typicalFloorArea > 0 ? sellableArea / typicalFloorArea : 0,
        numFloors: params.minFloors,
        minFloors: params.minFloors,
        totalGFA: totalGFA, 
        maxAllowableGFA: (plotArea * params.maxFar),
        fitsInPlot,
        totalHeight,
        moduleCount: layoutData.moduleCount,
        plotArea,
        coverage: (params.groundFloorGFA / (plotArea || 1)) * 100, 
        podiumTotalArea: podiumGFA
    };
  }, [layoutData, params]);

  const handleAnalyze = async () => {
    setAnalysisStatus(AnalysisStatus.LOADING);
    try {
      const result = await analyzeArchitecture(params, stats);
      setAnalysisResult(result);
      setAnalysisStatus(AnalysisStatus.SUCCESS);
    } catch (error) {
      setAnalysisStatus(AnalysisStatus.ERROR);
    }
  };

  return (
    <div className="flex flex-col h-screen w-full bg-slate-50">
      <header className="h-14 bg-white border-b border-slate-200 flex items-center px-6 justify-between z-30">
        <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center text-white font-bold">TF</div>
            <h1 className="text-lg font-bold text-slate-800">TowerForge AI</h1>
        </div>
      </header>
      <div className="flex flex-1 overflow-hidden">
        <ControlPanel 
            params={params} 
            onChange={setParams} 
            onClearManual={() => setManualRects([])}
        />
        <main className="flex-1 relative flex flex-col">
            <FloorPlanViewer 
                params={params} 
                generatedLayout={layoutData.rects} 
                stats={stats} 
                onManualEdit={params.towerShape === 'manual' ? handleManualEdit : undefined}
            />
        </main>
        <StatsPanel 
          params={params} 
          stats={stats} 
          onAnalyze={handleAnalyze} 
          analysisStatus={analysisStatus} 
          analysisResult={analysisResult} 
        />
      </div>
    </div>
  );
}

function checkOverlapArr(arr: Rect[], r: Rect) {
    return arr.some(ex => {
        if (ex.type !== 'module' && ex.type !== 'corridor') return false; 
        return checkOverlap(ex, r);
    });
}

export default App;