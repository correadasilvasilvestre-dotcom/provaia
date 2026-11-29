import express from "express";
import multer from "multer";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === "application/pdf" || file.originalname.toLowerCase().endsWith(".pdf")) cb(null, true);
    else cb(new Error("Envie um arquivo PDF."));
  }
});

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) => res.json({
  ok: true,
  aiConfigured: Boolean(process.env.GEMINI_API_KEY),
  provider: "Google Gemini"
}));

app.post("/api/generate-quiz", upload.single("pdf"), async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({ error: "A IA ainda não foi configurada. Adicione GEMINI_API_KEY nas variáveis de ambiente do Render." });
    }
    if (!req.file) return res.status(400).json({ error: "Selecione um arquivo PDF." });

    const parsed = await pdfParse(req.file.buffer);
    const sourceText = (parsed.text || "").trim();
    if (sourceText.length < 80) {
      return res.status(422).json({ error: "Não consegui extrair texto suficiente. Se o PDF for escaneado como imagem, será necessário adicionar OCR." });
    }

    const prompt = `Você é um professor e elaborador de simulados. Leia o conteúdo abaixo e transforme as questões encontradas em um questionário de múltipla escolha em português brasileiro.
Regras:
- Gere entre 5 e 20 questões, conforme a quantidade de conteúdo disponível.
- Priorize questões originais do PDF. Se houver questões discursivas, transforme-as em múltipla escolha sem mudar o conteúdo cobrado.
- Cada questão deve ter exatamente 4 alternativas plausíveis.
- "correctIndex" deve ser um número inteiro de 0 a 3.
- Inclua uma explicação clara da resposta correta e um tópico de estudo.
- Não invente um gabarito se o documento não permitir determinar a resposta. Nesses casos, use "needsReview": true e explique a incerteza.
- Se houver gabarito no PDF, use-o como referência, mas confira coerência.
- Retorne somente um objeto JSON válido, sem markdown, com as propriedades title (string), summary (string) e questions (array). Cada questão deve ter question (string), options (array de 4 strings), correctIndex (número), explanation (string), topic (string) e needsReview (boolean).

Conteúdo extraído do PDF:
${sourceText.slice(0, 65000)}`;

    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash-lite";
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json"
        }
      })
    });

    const apiResult = await response.json();
    if (!response.ok) {
      console.error("Gemini API error:", apiResult);
      const apiMessage = apiResult?.error?.message || "Não foi possível gerar o questionário.";
      if (response.status === 429) {
        return res.status(429).json({ error: "O limite gratuito de uso do Gemini foi atingido. Aguarde a renovação do limite e tente novamente. Detalhe: " + apiMessage });
      }
      if (response.status === 400 || response.status === 403 || response.status === 404) {
        return res.status(response.status).json({ error: "O Gemini recusou a solicitação. Confira a chave GEMINI_API_KEY, se a API está habilitada e se o modelo GEMINI_MODEL está disponível. Detalhe: " + apiMessage });
      }
      return res.status(502).json({ error: apiMessage });
    }

    const raw = apiResult?.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("").trim();
    if (!raw) return res.status(502).json({ error: "O Gemini não retornou texto. Tente novamente com outro PDF." });

    let quiz;
    try {
      quiz = JSON.parse(raw);
    } catch {
      console.error("Gemini returned invalid JSON:", raw.slice(0, 1000));
      return res.status(502).json({ error: "A IA retornou uma resposta em formato inesperado. Tente novamente." });
    }

    if (!Array.isArray(quiz.questions) || quiz.questions.length === 0) {
      return res.status(422).json({ error: "A IA não encontrou questões suficientes neste PDF." });
    }

    quiz.questions = quiz.questions.slice(0, 20).map((q) => ({
      question: String(q.question || ""),
      options: Array.isArray(q.options) ? q.options.slice(0, 4).map(String) : [],
      correctIndex: Number.isInteger(q.correctIndex) ? q.correctIndex : 0,
      explanation: String(q.explanation || "Revise este conteúdo."),
      topic: String(q.topic || "Revisão geral"),
      needsReview: Boolean(q.needsReview)
    })).filter(q => q.question && q.options.length === 4 && q.correctIndex >= 0 && q.correctIndex <= 3);

    if (quiz.questions.length === 0) {
      return res.status(422).json({ error: "A IA não retornou questões em um formato válido. Tente novamente." });
    }
    res.json(quiz);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message || "Não foi possível processar o PDF." });
  }
});

app.use((err, _req, res, _next) => {
  res.status(400).json({ error: err.message || "Erro ao enviar o arquivo." });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`ProvaIA disponível em http://localhost:${port}`));
