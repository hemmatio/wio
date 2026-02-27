import { GoogleGenAI } from "@google/genai";
import {
  llmFailureResult,
  llmSuccessResult,
  validateAndPreparePrompt,
  type LLMResult,
  type LLMSource,
} from "./index";

export class GoogleLLMSource implements LLMSource {
  private readonly ai: GoogleGenAI;

  constructor(
    private readonly model: string,
    private readonly apiKey: string,
  ) {
    this.model = model;
    this.ai = new GoogleGenAI({ apiKey });
  }

  async getGeneratedContentText(prompt: string): Promise<string | undefined> {
    return this.ai.models
      .generateContent({
        model: this.model,
        contents: prompt,
      })
      .then((response) => response.text);
  }

  async generateText(prompt: string): Promise<LLMResult> {
    const { isValid, error, newPrompt } = validateAndPreparePrompt(prompt);

    if (!isValid) return llmFailureResult(error!);

    let text: string | undefined;

    try {
      text = await this.getGeneratedContentText(newPrompt!);
    } catch {
      return llmFailureResult("Failed to generate a response from the LLM.");
    }

    if (!text) return llmFailureResult("The model returned an empty response.");

    return llmSuccessResult(text);
  }
}
