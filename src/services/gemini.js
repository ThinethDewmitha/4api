/**
 * BuildX AI – Server-proxied AI Client Service
 * All 4 providers (Gemini, OpenAI, Groq, optional Claude) execute on the server.
 */
import { getFirebaseAuth } from './firebase';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

export function initializeGemini() {
  // Handled server-side via GEMINI_API_KEY
}

async function getAuthHeaders() {
  const auth = getFirebaseAuth();
  if (!auth?.currentUser) return {};
  const token = await auth.currentUser.getIdToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function getAiProvidersStatus() {
  const res = await fetch(`${API_BASE}/ai/status`);
  if (!res.ok) {
    throw new Error('Could not reach server AI status endpoint.');
  }
  return res.json();
}

export async function testAiProvider(provider) {
  const headers = {
    'Content-Type': 'application/json',
    ...(await getAuthHeaders()),
  };
  const res = await fetch(`${API_BASE}/ai/test`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ provider }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Could not test ${provider} (${res.status}).`);
  }
  return data.result;
}

export async function validateApiKey() {
  try {
    const status = await getAiProvidersStatus();
    return {
      valid: status.configuredCount > 0,
      model: 'multi-ai',
      status,
    };
  } catch {
    return { valid: false, error: 'Could not reach server AI status endpoint.' };
  }
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      resolve(result.split(',')[1] || '');
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function encodeImageFiles(imageFiles) {
  const images = [];
  for (const [side, file] of Object.entries(imageFiles || {})) {
    if (!file) continue;
    const data = await fileToBase64(file);
    images.push({
      side,
      mimeType: file.type || 'image/jpeg',
      data,
    });
  }
  return images;
}

export async function analyzeSite(imageFiles, specs, siteLocation = null) {
  const images = await encodeImageFiles(imageFiles);
  const headers = {
    'Content-Type': 'application/json',
    ...(await getAuthHeaders()),
  };
  const res = await fetch(`${API_BASE}/ai/analyze`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ images, specs, siteLocation }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Site analysis failed (${res.status}).`);
  }
  return data.analysis;
}

export async function generateBlueprintImage(specs, analysis) {
  try {
    const res = await fetch(`${API_BASE}/ai/blueprint-image`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ specs, analysis }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.image || null;
  } catch {
    return null;
  }
}

export async function refineBlueprint(currentAnalysis, feedback, specs) {
  const headers = {
    'Content-Type': 'application/json',
    ...(await getAuthHeaders()),
  };
  const res = await fetch(`${API_BASE}/ai/refine`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ currentAnalysis, feedback, specs }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Could not refine blueprint (${res.status}).`);
  }
  return data.analysis;
}

export async function validateSpecs() {
  return [];
}