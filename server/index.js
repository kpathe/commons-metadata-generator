import express from "express";
import multer from "multer";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const DEFAULT_MODEL = "gemini-2.5-flash";
const GEMINI_ENDPOINT =
  "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent";

const SUPPORTED_LANGUAGES = {
  en: "English",
  hi: "Hindi",
  bn: "Bengali",
  ta: "Tamil",
  es: "Spanish",
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const distPath = path.join(projectRoot, "dist");

loadDotEnv(path.join(projectRoot, ".env"));

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_request, file, callback) => {
    if (!file.mimetype.startsWith("image/")) {
      callback(new UserFacingError("Please upload a valid image file."));
      return;
    }
    callback(null, true);
  },
});

app.post("/api/analyze", upload.single("image"), async (request, response, next) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new UserFacingError("Server is missing GEMINI_API_KEY.", 500);
    }

    if (!request.file) {
      throw new UserFacingError("Upload an image first.");
    }

    const languages = normalizeLanguages(request.body.languages);
    const result = await callGemini({
      apiKey,
      imageBuffer: request.file.buffer,
      mimeType: request.file.mimetype,
      languages,
    });

    response.json(result);
  } catch (error) {
    next(error);
  }
});

app.use(express.static(distPath));

app.get("*", (_request, response) => {
  response.sendFile(path.join(distPath, "index.html"));
});

app.use((error, _request, response, _next) => {
  if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
    response.status(400).json({ error: "Image is too large. Please upload a file under 8 MB." });
    return;
  }

  const statusCode = error.statusCode || 500;
  response.status(statusCode).json({
    error: error.expose ? error.message : "Unexpected server error.",
  });
});

const port = Number(process.env.PORT || 3000);
app.listen(port, "0.0.0.0", () => {
  console.log(`Commons AI Metadata Generator listening on port ${port}`);
});

class UserFacingError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "UserFacingError";
    this.statusCode = statusCode;
    this.expose = true;
  }
}

function normalizeLanguages(value) {
  const submitted = Array.isArray(value) ? value : value ? [value] : [];
  const seen = [];

  for (const code of submitted) {
    if (SUPPORTED_LANGUAGES[code] && !seen.includes(code)) {
      seen.push(code);
    }
  }

  const codes = seen.length ? seen : ["en"];
  return codes.map((code) => ({ code, name: SUPPORTED_LANGUAGES[code] }));
}

async function callGemini({ apiKey, imageBuffer, mimeType, languages }) {
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const endpoint = GEMINI_ENDPOINT.replace("{model}", model);
  const geminiResponse = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: "user",
          parts: [
            { text: buildPrompt(languages) },
            {
              inlineData: {
                mimeType,
                data: imageBuffer.toString("base64"),
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!geminiResponse.ok) {
    throw new UserFacingError(await extractGeminiError(geminiResponse), 502);
  }

  const data = await geminiResponse.json();
  const text = extractText(data);
  const parsed = parseJsonResponse(text);
  return shapeResult(parsed, languages);
}

function buildPrompt(languages) {
  const languageLines = languages
    .map((language) => `- ${language.code}: ${language.name}`)
    .join("\n");

  return `
You are helping prepare metadata suggestions for Wikimedia Commons.
Analyze the uploaded image and return only valid JSON.

Selected languages:
${languageLines}

Return this exact JSON shape:
{
  "captions": {
    "language_code": "short caption in that language, 125 characters or less"
  },
  "descriptions": {
    "language_code": "neutral factual description in that language"
  },
  "categories": [
    "Wikimedia Commons category name without the Category: prefix"
  ],
  "main_subjects": [
    "visible subject or concept"
  ],
  "warnings": [
    "uncertainties, if any"
  ]
}

Rules:
- Use only the selected language codes as keys.
- Do not invent proper names, exact places, dates, artwork titles, or species unless visible in the image.
- Prefer broad real Wikimedia Commons-style categories, such as Photographs of trees, Bridges, Portrait photographs, Street markets, or Food.
- Keep categories in English because Wikimedia Commons category names are generally English.
- Make captions short and suitable for Wikimedia Commons structured data.
- Keep descriptions neutral and factual, without promotional language.
`.trim();
}

function extractText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) {
    throw new UserFacingError("Gemini returned an unexpected response.", 502);
  }

  const text = parts.map((part) => part.text || "").join("").trim();
  if (!text) {
    throw new UserFacingError("Gemini did not return text for this image.", 502);
  }
  return text;
}

function parseJsonResponse(text) {
  let cleaned = text.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/u, "").trim();
  }

  try {
    const parsed = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Unexpected JSON root.");
    }
    return parsed;
  } catch (error) {
    throw new UserFacingError("Gemini returned invalid JSON. Try again.", 502);
  }
}

function shapeResult(parsed, languages) {
  const codes = languages.map((language) => language.code);
  const captions = isPlainObject(parsed.captions) ? parsed.captions : {};
  const descriptions = isPlainObject(parsed.descriptions) ? parsed.descriptions : {};

  return {
    languages,
    captions: Object.fromEntries(codes.map((code) => [code, cleanString(captions[code])])),
    descriptions: Object.fromEntries(codes.map((code) => [code, cleanString(descriptions[code])])),
    categories: cleanStringList(parsed.categories),
    main_subjects: cleanStringList(parsed.main_subjects),
    warnings: cleanStringList(parsed.warnings),
  };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function cleanString(value) {
  return String(value || "").trim();
}

function cleanStringList(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((item) => cleanString(item)).filter(Boolean);
}

async function extractGeminiError(response) {
  try {
    const details = await response.json();
    const message = details?.error?.message;
    if (message) {
      return `Gemini API error: ${message}`;
    }
  } catch (_error) {
    // The HTTP status is enough if Gemini did not return JSON.
  }

  return `Gemini API returned HTTP ${response.status}.`;
}

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) {
    return;
  }

  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/u);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
      continue;
    }

    const [rawKey, ...rawValueParts] = trimmed.split("=");
    const key = rawKey.trim();
    const value = rawValueParts.join("=").trim().replace(/^["']|["']$/gu, "");
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}
