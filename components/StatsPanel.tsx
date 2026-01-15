import React from 'react';
import { FloorStats, ProjectParams, AnalysisStatus } from '../types';
import { TrendingUp, CheckCircle, AlertTriangle, Layers, Target, Box, Sparkles, Loader2, Grid3X3 } from 'lucide-react';

interface StatsPanelProps {
  stats: FloorStats;
  params: ProjectParams;
  onAnalyze: () => void;
  analysisStatus: AnalysisStatus;
  analysisResult: string | null;
}

export const StatsPanel: React.FC<StatsPanelProps> = ({ 
  stats, 
  params, 
  onAnalyze, 
  analysisStatus, 
  analysisResult 
}) => {
  const formatNum = (n: number | undefined) => (n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
  const coverageStatus = stats.coverage <= params.targetCoverage;

  return (
    <div className="w-96 bg-white border-l border-slate-200 flex flex-col h-full shadow-lg z-20 overflow-y-auto">
      <div className="p-6 border-b border-slate-100">
        <h2 className="text-xl font-bold text-slate-800 mb-1">Project Statistics</h2>
        <p className="text-sm text-slate-500">GFA excludes balconies per requirement</p>
      </div>

      <div className="p-6 space-y-6">
        <button 
          onClick={onAnalyze}
          disabled={analysisStatus === AnalysisStatus.LOADING}
          className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-lg font-bold flex items-center justify-center gap-2 hover:from-blue-700 hover:to-indigo-700 transition-all disabled:opacity-50"
        >
          {analysisStatus === AnalysisStatus.LOADING ? <Loader2 className="animate-spin" size={18} /> : <Sparkles size={18} />}
          AI Design Review
        </button>

        {analysisStatus !== AnalysisStatus.IDLE && (
          <div className="p-4 bg-indigo-50 rounded-lg border border-indigo-100 text-sm">
            <h4 className="font-bold text-indigo-900 mb-2 flex items-center gap-2">
              <Sparkles size={14} /> AI Insights
            </h4>
            {analysisStatus === AnalysisStatus.LOADING ? (
              <p className="text-indigo-600 animate-pulse">Analyzing architectural logic...</p>
            ) : analysisStatus === AnalysisStatus.ERROR ? (
              <p className="text-red-600">Failed to generate analysis.</p>
            ) : (
              <div className="text-slate-700 whitespace-pre-wrap leading-relaxed">
                {analysisResult}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
             <div className={`p-3 rounded-lg border ${stats.fitsInPlot ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
                <div className="flex flex-col gap-1">
                     <span className={`text-xs font-bold ${stats.fitsInPlot ? 'text-green-700' : 'text-red-700'}`}>TOWER FIT</span>
                     {stats.fitsInPlot ? <CheckCircle size={20} className="text-green-600"/> : <AlertTriangle size={20} className="text-red-600"/>}
                     <span className="text-xs text-slate-600 mt-1">{stats.fitsInPlot ? "Within Setbacks" : "Setback Violation"}</span>
                </div>
             </div>
             <div className={`p-3 rounded-lg border ${coverageStatus ? 'bg-blue-50 border-blue-200' : 'bg-orange-50 border-orange-200'}`}>
                <div className="flex flex-col gap-1">
                     <span className={`text-xs font-bold ${coverageStatus ? 'text-blue-700' : 'text-orange-700'}`}>PODIUM COV.</span>
                     <span className="text-xl font-bold">{stats.coverage.toFixed(1)}%</span>
                     <span className="text-xs text-slate-500 mt-1">Target: {params.targetCoverage}%</span>
                </div>
             </div>
        </div>

        <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
            <div className="flex justify-between items-center">
                <span className="text-xs font-semibold text-slate-500 flex items-center gap-1"><Layers size={14}/> TOWER HEIGHT</span>
                <span className="text-lg font-bold text-slate-800">{stats.totalHeight.toFixed(1)} m</span>
            </div>
            <div className="flex justify-between items-center">
                <span className="text-xs font-semibold text-slate-500 flex items-center gap-1"><Target size={14}/> TYPICAL FLOOR</span>
                <span className="text-sm font-mono text-slate-700">{formatNum(stats.floorArea)} m²</span>
            </div>
            <div className="flex justify-between items-center pt-2 border-t border-slate-200 mt-1">
                <span className="text-xs font-semibold text-slate-500 flex items-center gap-1"><Grid3X3 size={14}/> MODULES / FLR</span>
                <span className="text-sm font-bold text-slate-700">{stats.moduleCount}</span>
            </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <Box size={16} className="text-orange-500" /> Podium & Base
          </h3>
          <div className="space-y-2 text-sm bg-orange-50/50 p-4 rounded-lg border border-orange-100">
            <div className="flex justify-between py-1 border-b border-orange-100">
              <span className="text-orange-700">Podium Built-up Area</span>
              <span className="font-bold text-orange-900">{formatNum(stats.podiumTotalArea)} m²</span>
            </div>
            <div className="flex justify-between text-xs pt-1">
              <span className="text-orange-600">Levels</span>
              <span className="text-orange-900">{params.podiumFloors}</span>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <TrendingUp size={16} /> GFA Compliance
          </h3>
          <div className="space-y-2 text-sm bg-indigo-50/50 p-4 rounded-lg border border-indigo-100">
            <div className="flex justify-between py-1 border-b border-indigo-100">
              <span className="text-indigo-700 font-bold">Tower GFA</span>
              <span className="font-bold text-indigo-900">{formatNum(stats.totalGFA)} m²</span>
            </div>
            <div className="flex justify-between text-xs pt-1">
              <span className="text-indigo-600">Max Allowable (Limit)</span>
              <span className="text-indigo-900">{formatNum(params.totalGFA)} m²</span>
            </div>
            <div className={`text-xs font-bold mt-2 ${stats.totalGFA > params.totalGFA ? 'text-red-600' : 'text-green-600'}`}>
                {stats.totalGFA > params.totalGFA ? `⚠ Tower Exceeds Limit by ${formatNum(stats.totalGFA - params.totalGFA)} m²` : "✓ Tower Compliant"}
            </div>
          </div>
        </div>

        <div className="p-3 bg-slate-50 rounded border border-slate-200">
          <div className="text-xs text-slate-500 mb-1 font-semibold uppercase">Tower Efficiency</div>
          <div className="text-2xl font-bold text-slate-800">{(stats.efficiency * 100).toFixed(1)}%</div>
        </div>
      </div>
    </div>
  );
};