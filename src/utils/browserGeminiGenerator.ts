import {
  buildGeminiLessonPrompt,
  GeneratedLessonPayload,
  GenerateLessonParams,
  parseGeminiLessonResponse,
} from '../shared/geminiLessonSchema';

const TEACHER_GEMINI_KEY_STORAGE = 'edubot_teacher_gemini_api_key_v1';
const BROWSER_GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash'] as const;

export function loadTeacherGeminiApiKey(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (window.localStorage.getItem(TEACHER_GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function saveTeacherGeminiApiKey(apiKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = apiKey.trim();
    if (!clean) {
      window.localStorage.removeItem(TEACHER_GEMINI_KEY_STORAGE);
    } else {
      window.localStorage.setItem(TEACHER_GEMINI_KEY_STORAGE, clean);
    }
  } catch {
    // Non-fatal
  }
}

/**
 * Generates a 24-competency lesson directly from the Teacher's browser using the official
 * `@google/genai` SDK + the teacher's own local Gemini API Key (never stored in Git or Firestore).
 * Allows full AI lesson generation even on static hosting (GitHub Pages)!
 */
export async function generateLessonQuestionsInBrowser(
  params: GenerateLessonParams,
  apiKey: string,
): Promise<GeneratedLessonPayload> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('Chưa nhập Gemini API Key của Giáo viên.');
  }

  const { GoogleGenAI, Type } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey: cleanKey });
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
  for (const model of BROWSER_GEMINI_MODELS) {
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
      // Only fall back to secondary model on model-not-found / overload; surface invalid API key immediately
      if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED|401|403/i.test(msg)) {
        throw new Error(
          'Gemini API Key không hợp lệ hoặc chưa được kích hoạt. Vui lòng kiểm tra lại API Key lấy từ Google AI Studio (aistudio.google.com/apikey).',
        );
      }
    }
  }

  const msg = lastErr instanceof Error ? lastErr.message : String(lastErr ?? 'Lỗi kết nối Gemini AI.');
  throw new Error(`Không thể tạo câu hỏi từ Gemini AI: ${msg}`);
}
