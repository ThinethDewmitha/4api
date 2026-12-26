/**
 * BuildX AI – Multi-AI orchestration client
 * Server coordinates Gemini, OpenAI, Groq, and optional Anthropic Claude.
 */
import {
  initializeGemini,
  validateApiKey as validateGeminiKey,
  analyzeSite,
  generateBlueprintImage,
  refineBlueprint,
  validateSpecs,
  getAiProvidersStatus,
  testAiProvider,
} from './gemini';
import { validateGroqKey, isGroqReady } from './groq';

export {
  initializeGemini,
  validateGeminiKey,
  validateGroqKey,
  isGroqReady,
  analyzeSite,
  generateBlueprintImage,
  refineBlueprint,
  validateSpecs,
  getAiProvidersStatus,
  testAiProvider,
};

export function initializeAI() {
  // All 4 AI providers are configured and initialized on the server
}
