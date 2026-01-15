
export type TowerShape = 'central' | 'bar-double' | 'bar-single' | 'l-shape-single' | 'l-shape-double' | 'u-shape-single' | 'u-shape-double' | 'wrap-plot' | 'wrap-plot-single' | 'wrap-plot-double' | 'manual';
export type PlotMode = 'dimensions' | 'coordinates';

export interface Point {
  x: number;
  y: number;
}

export interface ProjectParams {
  // Plot & Zoning
  plotMode: PlotMode;
  plotWidth: number;
  plotDepth: number;
  plotCoordinates: Point[];
  setback: number;
  podiumSetback: number;
  maxFar: number; 
  
  // Project Targets
  totalGFA: number;
  minFloors: number;
  targetCoverage: number;
  
  // Base & Podium
  groundFloorGFA: number;
  podiumGFA: number;
  podiumFloors: number;
  groundFloorHeight: number;
  podiumFloorHeight: number;

  // Design
  towerShape: TowerShape;
  orientationEdge: number;
  moduleRotation: boolean; // New
  offsetX: number; 
  offsetY: number; 

  // Grid & Structure
  gridSize: number;
  typicalFloorHeight: number;
  
  // Units/Modules
  moduleDepth: number;
  cornerModule: 'default' | 'square';
  
  // Circulation
  corridorWidth: number;
  
  // External
  balconyDepth: number;
}

export interface FloorStats {
  floorArea: number; 
  corridorArea: number;
  sellableArea: number;
  efficiency: number; 
  totalHeight: number; 
  numFloors: number; 
  minFloors: number; 
  totalGFA: number;
  maxAllowableGFA: number;
  fitsInPlot: boolean;
  moduleCount: number;
  plotArea: number;
  coverage: number; 
  podiumTotalArea: number;
}

export enum AnalysisStatus {
  IDLE = 'IDLE',
  LOADING = 'LOADING',
  SUCCESS = 'SUCCESS',
  ERROR = 'ERROR'
}

export interface Rect {
  cx: number;
  cy: number;
  width: number;
  height: number;
  rotation: number; 
  type: 'core' | 'corridor' | 'module' | 'balcony' | 'plot' | 'setback';
  id?: string;
}