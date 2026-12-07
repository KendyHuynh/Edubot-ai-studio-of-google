import { GoogleGenAI, Type } from '@google/genai';
import {
  buildGeminiLessonPrompt,
  GeneratedLessonPayload,
  GenerateLessonParams,
  parseGeminiLessonResponse,
  QuestionStylePreset,
} from '../src/shared/geminiLessonSchema';

export type { GeneratedLessonPayload, QuestionStylePreset };

const SERVER_GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-2.5-flash', 'gemini-2.0-flash'] as const;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function generateLessonQuestions(
  params: GenerateLessonParams,
): Promise<GeneratedLessonPayload> {
  const ai = getGeminiClient();
  const { systemInstruction, parts, allowedTypes } = buildGeminiLessonPrompt(params);

  const responseSchema = {
    type: Type.OBJECT,
    properties: {
      title: { type: Type.STRING },
      topic: { type: Type.STRING },
      summary: { type: Type.STRING },
      questions: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            type: {
              type: Type.STRING,
              enum: allowedTypes,
            },
            questionText: { type: Type.STRING },
            options: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            aiSearchKeywordHint: { type: Type.STRING },
            correctAnswer: { type: Type.STRING },
            competencyIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            explanation: { type: Type.STRING },
          },
          required: [
            'type',
            'questionText',
            'aiSearchKeywordHint',
            'correctAnswer',
            'competencyIds',
            'explanation',
          ],
        },
      },
    },
    required: ['title', 'topic', 'summary', 'questions'],
  };

  let lastErr: unknown = null;
  for (const model of SERVER_GEMINI_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: { parts },
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema,
        },
      });
      return parseGeminiLessonResponse(response.text ?? '{}', params, allowedTypes);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|API key not valid/i.test(msg)) {
        throw err;
      }
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error('Không thể tạo câu hỏi từ Gemini AI.');
}
