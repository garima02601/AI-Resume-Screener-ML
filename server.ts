import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: "10mb" }));

// Server-side Gemini API client
const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
};

// API Route: AI-powered Resume Parser & Semantic Screener
app.post("/api/screen-resume", async (req, res) => {
  try {
    const { resumeText, jobDescription, roleTitle } = req.body;

    if (!resumeText || !jobDescription) {
      return res.status(400).json({ error: "Resume text and Job description are required" });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: "Gemini API key is missing on server. Local engine available.",
      });
    }

    const prompt = `
Act as an expert AI HR Specialist and ML Resume Classifier. Analyze the candidate resume against the provided Job Description for the role of "${roleTitle || "Target Role"}".

Candidate Resume Text:
${resumeText}

Job Description:
${jobDescription}

Perform a rigorous NLP analysis, skill extraction, and candidate classification. Output JSON.
    `;

    const response = await ai.models.generateContent({
      model: "gemini-3.6-flash",
      contents: prompt,
      config: {
        systemInstruction:
          "You are an expert NLP Resume Screener and Candidate Ranking System. Output valid JSON adhering strictly to the requested schema.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            candidateName: { type: Type.STRING },
            fitCategory: {
              type: Type.STRING,
              description: "One of: Top Fit, Strong Match, Potential Match, Low Fit",
            },
            overallScore: { type: Type.NUMBER, description: "Score from 0 to 100" },
            skillMatchScore: { type: Type.NUMBER, description: "Score from 0 to 100" },
            experienceScore: { type: Type.NUMBER, description: "Score from 0 to 100" },
            educationScore: { type: Type.NUMBER, description: "Score from 0 to 100" },
            confidence: { type: Type.NUMBER, description: "Model confidence percentage 0 to 100" },
            extractedSkills: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            matchingSkills: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            missingSkills: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            yearsOfExperience: { type: Type.NUMBER },
            educationLevel: { type: Type.STRING },
            summary: { type: Type.STRING, description: "Executive summary for the recruiter" },
            keyStrengths: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            suggestedInterviewQuestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            "fitCategory",
            "overallScore",
            "skillMatchScore",
            "extractedSkills",
            "matchingSkills",
            "missingSkills",
            "summary",
          ],
        },
      },
    });

    const jsonText = response.text ? response.text.trim() : "{}";
    const result = JSON.parse(jsonText);

    return res.json({ success: true, result });
  } catch (err: any) {
    console.error("Error in /api/screen-resume:", err);
    return res.status(500).json({ error: err.message || "Failed to process resume with Gemini" });
  }
});

// API Route: System Status
app.get("/api/status", (req, res) => {
  res.json({
    status: "online",
    geminiConfigured: !!process.env.GEMINI_API_KEY,
    timestamp: new Date().toISOString(),
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
