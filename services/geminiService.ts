import { GoogleGenAI } from "@google/genai";
import { ProjectParams, FloorStats } from "../types";

const initGenAI = () => {
  const apiKey = process.env.API_KEY;
  if (!apiKey) {
    throw new Error("API Key not found via process.env.API_KEY");
  }
  return new GoogleGenAI({ apiKey });
};

export const analyzeArchitecture = async (
  params: ProjectParams,
  stats: FloorStats
): Promise<string> => {
  try {
    const ai = initGenAI();
    
    const prompt = `
      Act as a senior high-rise architect. Analyze the following conceptual tower floor plate and provide a brief, professional critique and 3 specific actionable recommendations for optimization.
      
      Project Data:
      - Shape Typology: ${params.towerShape}
      - Target GFA: ${params.totalGFA.toLocaleString()} sqm
      - Floor Count: ${stats.numFloors} (Min req: ${params.minFloors})
      - Setback Distance: ${params.setback}m
      - Grid Size: ${params.gridSize}m
      - Module Depth: ${params.moduleDepth}m
      
      Current Floor Plate Stats:
      - Modules Per Floor: ${stats.moduleCount}
      - Efficiency: ${(stats.efficiency * 100).toFixed(1)}% (Target > 80%)
      - Floor Plate Area: ${stats.floorArea.toFixed(0)} sqm
      - Max Allowable (Zoning): ${stats.maxAllowableGFA.toFixed(0)} sqm
      - Fits in Plot (incl. Setbacks): ${stats.fitsInPlot ? 'Yes' : 'NO (VIOLATION)'}
      
      Focus on massing logic, setback compliance, circulation efficiency, and plot utilization.
      Keep the tone constructive and technical.
    `;

    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        thinkingConfig: { thinkingBudget: 0 } // Fast response
      }
    });

    return response.text || "No analysis generated.";
  } catch (error) {
    console.error("Gemini API Error:", error);
    throw new Error("Failed to generate analysis. Please check your API key.");
  }
};