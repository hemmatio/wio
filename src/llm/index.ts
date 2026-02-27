const MAX_PROMPT_LENGTH = 6767;

export declare interface LLMResult {
  success: boolean;
  response?: string;
  error?: string;
}

export declare interface LLMSource {
  /**
   * Sends a text prompt to the model and returns a structured result.
   *
   * @param prompt - The user's text prompt (must be non-empty, max 6767 chars)
   * @returns An LLMResult object containing either the response or an error
   */
  generateText(prompt: string): Promise<LLMResult>;
}

/**
 * Interface that enforces the constructor shape for LLMSource classes.
 */
export declare interface LLMSourceConstructor {
  new (model: string, apiKey: string): LLMSource;
}

export function llmFailureResult(error: string): LLMResult {
  return { success: false, error };
}

export function llmSuccessResult(response: string): LLMResult {
  return { success: true, response };
}

declare interface PromptValidationResult {
  isValid: boolean;
  newPrompt?: string;
  error?: string;
}

/**
 * Validates and prepares a prompt for the LLM.
 *
 * @param prompt - The prompt to validate and prepare
 * @returns A PromptValidationResult object containing either the new prompt or an error
 */
export function validateAndPreparePrompt(
  prompt: string,
): PromptValidationResult {
  prompt = prompt.trim();

  if (!prompt || prompt.length === 0) {
    return {
      isValid: false,
      error: "A non-empty 'prompt' string is required.",
    };
  }

  if (prompt.length > MAX_PROMPT_LENGTH) {
    return {
      isValid: false,
      error: `Prompt must not exceed ${MAX_PROMPT_LENGTH} characters.`,
    };
  }

  return { isValid: true, newPrompt: prompt };
}
