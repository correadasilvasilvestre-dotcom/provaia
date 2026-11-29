import express from "express";
import multer from "multer";
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import OpenAI from "openai";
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

app.get("/api/health", (_req, res) => res.json({ ok: true, aiConfigured: Boolean(process.env.OPENAI_API_KEY) }));

app.post("/api/generate-quiz", upload.single("pdf"), async (req, res) => {
  try {
    if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: "A IA ainda não foi configurada. Adicione OPENAI_API_KEY ao arquivo .env." });
    if (!req.file) return res.status(400).json({ error: "Selecione um arquivo PDF." });

    const parsed = await pdfParse(req.file.buffer);
    const sourceText = (parsed.text || "").trim();
    if (sourceText.length < 80) {
      return res.status(422).json({ error: "Não consegui extrair texto suficiente. Se o PDF for escaneado como imagem, será necessário adicionar OCR." });
    }

    const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
    const prompt = `Você é um professor e elaborador de simulados. Leia o conteúdo abaixo e transforme as questões encontradas em um questionário de múltipla escolha em português brasileiro.
Regras:
- Gere entre 5 e 20 questões, conforme a quantidade de conteúdo disponível.
- Priorize questões originais do PDF. Se houver questões discursivas, transforme-as em múltipla escolha sem mudar o conteúdo cobrado.
- Cada questão deve ter 4 alternativas plausíveis.
- "correctIndex" deve ser um número de 0 a 3.
- Inclua uma explicação clara da resposta correta e um tópico de estudo.
- Não invente um gabarito se o documento não permitir determinar a resposta. Nesses casos, use "needsReview": true e explique a incerteza.
- Se houver gabarito no PDF, use-o como referência, mas confira coerência.
- Retorne somente JSON válido no formato solicitado.

Conteúdo extraído do PDF:
${sourceText.slice(0, 65000)}`;

    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || "gpt-4o-mini",
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: "Retorne JSON com a estrutura { title: string, summary: string, questions: [{ question: string, options: string[4], correctIndex: number, explanation: string, topic: string, needsReview: boolean }] }. Não inclua markdown." },
        { role: "user", content: prompt }
      ]
    });

    const raw = completion.choices?.[0]?.message?.content || "{}";
    const quiz = JSON.parse(raw);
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
