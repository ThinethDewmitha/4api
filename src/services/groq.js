/**
 * BuildX AI – Groq client stubs
 * Dual-AI Groq pass runs server-side automatically when GROQ_API_KEY is configured.
 */

export function initializeGroq() {
  // Handled server-side via GROQ_API_KEY
}

export function isGroqReady() {
  return false;
}

export async function validateGroqKey() {
  return { valid: true, model: 'server-managed' };
}

export async function groqVisionSiteAssessment() {
  return null;
}

export async function groqMergeDualAnalysis(geminiAnalysis) {
  return geminiAnalysis;
}

export async function refineBlueprintWithGroq() {
  throw new Error('Handled server-side.');
}
