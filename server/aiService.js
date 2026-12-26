/**
 * BuildX AI – 4-Provider Server-side AI Orchestrator
 * Supports: Google Gemini, OpenAI, Groq, and Anthropic Claude (optional).
 * All API keys are read strictly from server-side process.env.
 */
import { GoogleGenAI } from '@google/genai';

const GEMINI_MODEL = 'gemini-helium';

const OPENAI_URL = 'https://api.openai.com/v1/chat/completions';
const OPENAI_MODELS = ['gpt-4o', 'gpt-4o-mini'];

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages';
const ANTHROPIC_MODELS = ['claude-sonnet-4-20250514', 'claude-3-5-sonnet-20241022', 'claude-3-5-haiku-20241022'];

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_VISION_MODELS = [
    'meta-llama/llama-4-scout-17b-16e-instruct',
    'meta-llama/llama-4-maverick-17b-128e-instruct',
];
const GROQ_TEXT_MODELS = [
    'meta-llama/llama-4-maverick-17b-128e-instruct',
    'llama-3.3-70b-versatile',
    'meta-llama/llama-4-scout-17b-16e-instruct',
];

export const ALLOWED_PROVIDERS = ['gemini', 'openai', 'claude', 'groq'];

const PROVIDER_META = {
    gemini: {
        id: 'gemini',
        name: 'Google Gemini',
        envVar: 'GEMINI_API_KEY',
        optional: false,
        role: 'Multimodal site vision & primary structural blueprint',
    },
    openai: {
        id: 'openai',
        name: 'OpenAI',
        envVar: 'OPENAI_API_KEY',
        optional: false,
        role: 'Vision cross-check & engineering verification',
    },
    groq: {
        id: 'groq',
        name: 'Groq',
        envVar: 'GROQ_API_KEY',
        optional: false,
        role: 'Fast Llama vision scan & consensus report merge',
    },
    claude: {
        id: 'claude',
        name: 'Anthropic Claude',
        envVar: 'ANTHROPIC_API_KEY',
        optional: true,
        role: 'Optional deep code-compliance review & final audit',
    },
};

const PHOTO_LABELS = {
    front: 'Front View of Plot',
    left: 'Left Side View',
    right: 'Right Side View',
    ground: 'Ground / Soil Close-up',
    drone: 'Drone Aerial Top-Down View',
};

let geminiClient = null;
let lastGeminiKeyRef = null;

function getGeminiClient() {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
        const err = new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
        err.status = 503;
        throw err;
    }
    if (!geminiClient || lastGeminiKeyRef !== apiKey) {
        geminiClient = new GoogleGenAI({
            apiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
        });
        lastGeminiKeyRef = apiKey;
    }
    return geminiClient;
}

function isProviderConfigured(provider) {
    const meta = PROVIDER_META[provider];
    if (!meta) return false;
    return Boolean(process.env[meta.envVar]?.trim());
}

export function getAiStatus() {
    const providers = ALLOWED_PROVIDERS.map((id) => ({
        ...PROVIDER_META[id],
        configured: isProviderConfigured(id),
    }));
    const configuredCount = providers.filter((p) => p.configured).length;
    return {
        geminiConfigured: isProviderConfigured('gemini'),
        openaiConfigured: isProviderConfigured('openai'),
        claudeConfigured: isProviderConfigured('claude'),
        groqConfigured: isProviderConfigured('groq'),
        configuredCount,
        totalCount: providers.length,
        providers,
    };
}

function parseJsonFromText(text) {
    if (!text || typeof text !== 'string' || !text.trim()) {
        throw new Error('AI returned an empty response.');
    }
    const stripped = text.replace(/```json\n?/gi, '').replace(/```\n?/g, '').trim();
    try {
        return JSON.parse(stripped);
    } catch {
        const match = text.match(/```(?:json)?\s*\n?([\s\S]*?)\n?\s*```/i);
        if (match) {
            return JSON.parse(match[1].trim());
        }
        const firstBrace = stripped.indexOf('{');
        const lastBrace = stripped.lastIndexOf('}');
        if (firstBrace !== -1 && lastBrace > firstBrace) {
            return JSON.parse(stripped.slice(firstBrace, lastBrace + 1));
        }
        throw new Error('AI returned an unexpected JSON format.');
    }
}

async function fetchJsonWithTimeout(url, options, timeoutMs = 45000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { ...options, signal: controller.signal });
        const data = await res.json().catch(() => ({}));
        return { res, data };
    } catch (err) {
        if (err?.name === 'AbortError') {
            throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`);
        }
        throw err;
    } finally {
        clearTimeout(timer);
    }
}

function sanitizeErrorMessage(err, fallback = 'Request failed.') {
    const raw = err instanceof Error ? err.message : String(err || fallback);
    // Strip anything resembling an API key token just in case an upstream error echoes it
    return raw
        .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
        .replace(/sk-[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
        .replace(/gsk_[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
        .slice(0, 320);
}

// ─── Individual Provider Callers ──────────────────────────────────────────────
async function callGemini({ prompt, images = [], jsonMode = true, systemInstruction = '' }) {
    const ai = getGeminiClient();
    const input = [{ type: 'text', text: prompt }];
    for (const img of images) {
        if (!img?.data) continue;
        input.push({ type: 'text', text: `[${PHOTO_LABELS[img.side] || img.side}]` });
        input.push({
            type: 'image',
            mime_type: img.mimeType || 'image/jpeg',
            data: img.data,
        });
    }

    const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input,
        ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
        ...(jsonMode ? { response_format: { type: 'text', mime_type: 'application/json' } } : {}),
        store: false,
    });

    const text = interaction.output_text || '';
    return {
        model: GEMINI_MODEL,
        data: jsonMode ? parseJsonFromText(text) : text,
    };
}

async function callOpenAI({ prompt, images = [], jsonMode = true, systemInstruction = '', maxTokens = 4096 }) {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) throw new Error('OPENAI_API_KEY is not configured in Settings > Secrets.');

    const userContent = [{ type: 'text', text: prompt }];
    for (const img of images) {
        if (!img?.data) continue;
        userContent.push({ type: 'text', text: `[${PHOTO_LABELS[img.side] || img.side}]` });
        userContent.push({
            type: 'image_url',
            image_url: { url: `data:${img.mimeType || 'image/jpeg'};base64,${img.data}` },
        });
    }

    const messages = [];
    if (systemInstruction) messages.push({ role: 'system', content: systemInstruction });
    messages.push({ role: 'user', content: images.length ? userContent : prompt });

    let lastErr = null;
    for (const model of OPENAI_MODELS) {
        try {
            const { res, data } = await fetchJsonWithTimeout(OPENAI_URL, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    model,
                    messages,
                    max_tokens: maxTokens,
                    temperature: 0.25,
                    ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
                }),
            });

            if (!res.ok) {
                const msg = data?.error?.message || `OpenAI HTTP ${res.status}`;
                if (res.status === 401 || res.status === 403) {
                    throw new Error(`OpenAI key rejected (${res.status}): ${msg}`);
                }
                throw new Error(msg);
            }

            const text = data?.choices?.[0]?.message?.content || '';
            return { model, data: jsonMode ? parseJsonFromText(text) : text };
        } catch (err) {
            lastErr = err;
            if (err.message.includes('key rejected')) throw err;
        }
    }
    throw lastErr || new Error('OpenAI request failed.');
}

async function callClaude({ prompt, images = [], jsonMode = true, systemInstruction = '', maxTokens = 4096 }) {
    const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not configured in Settings > Secrets.');

    const content = [];
    for (const img of images) {
        if (!img?.data) continue;
        content.push({ type: 'text', text: `[${PHOTO_LABELS[img.side] || img.side}]` });
        content.push({
            type: 'image',
            source: {
                type: 'base64',
                media_type: img.mimeType || 'image/jpeg',
                data: img.data,
            },
        });
    }
    content.push({ type: 'text', text: prompt });

    let lastErr = null;
    for (const model of ANTHROPIC_MODELS) {
        try {
            const { res, data } = await fetchJsonWithTimeout(ANTHROPIC_URL, {
                method: 'POST',
                headers: {
                    'x-api-key': apiKey,
                    'anthropic-version': '2023-06-01',
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    model,
                    max_tokens: maxTokens,
                    ...(systemInstruction ? { system: systemInstruction } : {}),
                    messages: [{ role: 'user', content }],
                }),
            });

            if (!res.ok) {
                const msg = data?.error?.message || `Anthropic HTTP ${res.status}`;
                if (res.status === 401 || res.status === 403) {
                    throw new Error(`Claude key rejected (${res.status}): ${msg}`);
                }
                throw new Error(msg);
            }

            const text = Array.isArray(data?.content)
                ? data.content.filter((b) => b?.type === 'text').map((b) => b.text).join('\n')
                : '';
            return { model, data: jsonMode ? parseJsonFromText(text) : text };
        } catch (err) {
            lastErr = err;
            if (err.message.includes('key rejected')) throw err;
        }
    }
    throw lastErr || new Error('Anthropic Claude request failed.');
}

async function callGroq({ prompt, images = [], jsonMode = true, systemInstruction = '', maxTokens = 4096 }) {
    const apiKey = process.env.GROQ_API_KEY?.trim();
    if (!apiKey) throw new Error('GROQ_API_KEY is not configured in Settings > Secrets.');

    const models = images.length ? GROQ_VISION_MODELS : GROQ_TEXT_MODELS;
    const userContent = [{ type: 'text', text: prompt }];
    for (const img of images) {
        if (!img?.data) continue;
        userContent.push({ type: 'text', text: `[${PHOTO_LABELS[img.side] || img.side}]` });
        userContent.push({
            type: 'image_url',
            image_url: { url: `data:${img.mimeType || 'image/jpeg'};base64,${img.data}` },
        });
    }

    const messages = [];
    if (systemInstruction) messages.push({ role: 'system', content: systemInstruction });
    messages.push({ role: 'user', content: images.length ? userContent : prompt });

    let lastErr = null;
    for (const model of models) {
        try {
            const { res, data } = await fetchJsonWithTimeout(GROQ_URL, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${apiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    model,
                    messages,
                    max_tokens: maxTokens,
                    temperature: 0.25,
                    ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
                }),
            });

            if (!res.ok) {
                const msg = data?.error?.message || `Groq HTTP ${res.status}`;
                if (res.status === 401 || res.status === 403) {
                    throw new Error(`Groq key rejected (${res.status}): ${msg}`);
                }
                throw new Error(msg);
            }

            const text = data?.choices?.[0]?.message?.content || '';
            return { model, data: jsonMode ? parseJsonFromText(text) : text };
        } catch (err) {
            lastErr = err;
            if (err.message.includes('key rejected')) throw err;
        }
    }
    throw lastErr || new Error('Groq request failed.');
}

// ─── Live Provider Health Test ────────────────────────────────────────────────
export async function testProviderServer(provider) {
    if (!ALLOWED_PROVIDERS.includes(provider)) {
        const err = new Error('Invalid AI provider specified.');
        err.status = 400;
        throw err;
    }

    const meta = PROVIDER_META[provider];
    const start = Date.now();

    if (!isProviderConfigured(provider)) {
        return {
            provider,
            name: meta.name,
            envVar: meta.envVar,
            optional: meta.optional,
            configured: false,
            ok: false,
            latencyMs: 0,
            model: null,
            message: `${meta.envVar} is not set. Add it in Settings > Secrets and restart/refresh.`,
        };
    }

    const pingPrompt = 'Respond with JSON: {"ok":true,"status":"ready"}';

    try {
        let result;
        if (provider === 'gemini') {
            result = await callGemini({
                prompt: pingPrompt,
                jsonMode: true,
                systemInstruction: 'Return {"ok":true,"status":"ready"} only.',
            });
        } else if (provider === 'openai') {
            result = await callOpenAI({
                prompt: pingPrompt,
                jsonMode: true,
                systemInstruction: 'Return {"ok":true,"status":"ready"} only.',
                maxTokens: 64,
            });
        } else if (provider === 'claude') {
            result = await callClaude({
                prompt: pingPrompt,
                jsonMode: true,
                systemInstruction: 'Return {"ok":true,"status":"ready"} only.',
                maxTokens: 64,
            });
        } else {
            result = await callGroq({
                prompt: pingPrompt,
                jsonMode: true,
                systemInstruction: 'Return {"ok":true,"status":"ready"} only.',
                maxTokens: 64,
            });
        }

        return {
            provider,
            name: meta.name,
            envVar: meta.envVar,
            optional: meta.optional,
            configured: true,
            ok: true,
            latencyMs: Date.now() - start,
            model: result.model,
            message: `Connected successfully using ${result.model}.`,
        };
    } catch (err) {
        return {
            provider,
            name: meta.name,
            envVar: meta.envVar,
            optional: meta.optional,
            configured: true,
            ok: false,
            latencyMs: Date.now() - start,
            model: null,
            message: sanitizeErrorMessage(err, `${meta.name} connection failed.`),
        };
    }
}

// ─── Prompt Builders ──────────────────────────────────────────────────────────
function buildEngineeringPrompt({ specs, siteLocation, hasDronePhoto }) {
    let locationContext = '';
    if (siteLocation) {
        locationContext = `
**Site Location (GPS):**
- Coordinates: ${siteLocation.lat}, ${siteLocation.lng}
- Address: ${siteLocation.address || 'Not available'}
- Region: ${siteLocation.region || 'Not specified'}
- City: ${siteLocation.city || 'Not specified'}

Use this location to determine regional soil type, bearing capacity, seismic zone (IS 1893 if South Asia), climate conditions, and local building codes.
`;
    }

    const buildingType = specs?.buildingType || 'residential_house';
    const typeDescriptions = {
        compound_wall: 'This is a COMPOUND/BOUNDARY WALL. Focus on wall footing design, lateral stability, wind resistance, and pillar spacing.',
        retaining_wall: 'This is a RETAINING WALL holding back soil/earth. Focus on lateral earth pressure, weep holes/drainage, and sliding/overturning stability.',
        water_tank: 'This is a WATER TANK/RESERVOIR. Focus on waterproofing, hydrostatic pressure, wall thickness, base slab, and IS 3370 compliance.',
        commercial_building: 'This is a COMMERCIAL BUILDING. Consider higher live loads, larger spans, fire safety, and accessibility codes.',
        warehouse: 'This is a WAREHOUSE/INDUSTRIAL structure. Consider large clear spans, portal frames, industrial flooring, and loading access.',
        multi_story: 'This is a MULTI-STORY BUILDING. Focus on frame design, shear walls, seismic detailing, and vertical load transfer.',
        garage: 'This is a GARAGE/PARKING structure. Consider vehicle loads, clear heights, ramps, and ventilation.',
        boundary_fence: 'This is a BOUNDARY FENCE/PILLAR structure. Focus on pillar footings, spacing, height-to-thickness ratio, and wind load.',
    };
    const buildingTypeContext = buildingType in typeDescriptions
        ? `\n**IMPORTANT – Building Type:** ${typeDescriptions[buildingType]}\n`
        : '';

    return `You are a Senior Structural Engineer and Project Manager.
Analyze the provided construction site photos (Front, Sides, Ground close-up${hasDronePhoto ? ', and Drone aerial top-down view' : ''}) and specifications to produce a thorough, accurate engineering report compliant with IS 456, ACI 318, and Eurocodes. Write clearly so a beginner can understand every detail.
${locationContext}${buildingTypeContext}
**Building Specifications:**
- Building Type: ${buildingType.replace(/_/g, ' ')}
- Building Area: ${specs.area} ${specs.unit}²
- Dimensions: ${specs.length} × ${specs.width} ${specs.unit}
- Total Height: ${specs.totalHeight} ${specs.unit}
- Number of Floors: ${specs.floors}
- Wall Thickness: ${specs.wallThickness} mm
- Wall Material: ${specs.wallType}
- User Vision: "${String(specs.description || '').slice(0, 1500)}"

Return ONLY a valid JSON object matching this exact structure:
{
  "siteAssessment": {
    "soilNature": "Detailed soil type, bearing capacity estimate, and moisture observations",
    "terrainAnalysis": "Terrain slope, drainage efficiency, and site accessibility",
    "safetyConcerns": ["List of site-specific safety hazards identified from photos"]
  },
  "foundationEngineering": {
    "recommendedType": "e.g., Isolated Footing, Raft, or Strip",
    "depth": "Exact depth in meters with engineering justification",
    "width": "Exact width in meters",
    "reinforcement": "Steel bar sizing and spacing recommendation",
    "formulasUsed": ["Foundation formulas used for this calculation"]
  },
  "wiringAndElectrical": {
    "layoutStrategy": "Step-by-step wiring, conduit placement, and distribution board guide",
    "safetyProtocols": "Earthing requirements and circuit protection advice",
    "estimatedPoints": "Estimate of light, fan, and power points needed"
  },
  "concreteMixDesign": {
    "targetGrade": "e.g., M20 or M25",
    "ratio": "Cement:Sand:Aggregate ratio with water-cement ratio",
    "mixingInstructions": "Detailed site mixing procedure for beginners",
    "curingProcess": "Days and method for curing"
  },
  "materialEstimateSummary": {
    "cementBags": 0,
    "sandCft": 0,
    "aggregateCft": 0,
    "steelTons": 0,
    "bricksBlocks": 0,
    "currentMarketRateNotes": "Approximate cost estimate notes based on current market rates"
  },
  "stepByStepGuide": [
    {
      "phase": "e.g., Excavation",
      "steps": ["Task 1", "Task 2"],
      "safetyWarning": "Phase-specific safety warning"
    }
  ],
  "safetyWarnings": ["Critical site-wide safety measures for non-professionals"],
  "blueprintDescription": "Detailed architectural description for generating a 3D visualization.",
  "formulasAndCalculations": ["Formulas applied: Area, Concrete volume, Steel percentage, etc."]
}`;
}

function buildVisionAuditPrompt({ specs, siteLocation }) {
    const locationLine = siteLocation
        ? `GPS: ${siteLocation.region || siteLocation.city || siteLocation.address || `${siteLocation.lat}, ${siteLocation.lng}`}`
        : 'GPS: not provided';

    return `You are an independent Civil & Structural Engineer auditing construction site photos.
${locationLine}
Building: ${(specs?.buildingType || 'residential_house').replace(/_/g, ' ')}, ${specs.length}×${specs.width} ${specs.unit}, ${specs.floors} floor(s), ${specs.wallType} (${specs.wallThickness}mm).

Carefully examine ALL photos and return ONLY valid JSON:
{
  "soilObservations": "Detailed ground and soil observations visible in the photos",
  "terrainAndDrainage": "Slope, drainage paths, vegetation, and vehicle access",
  "boundaryAndContext": "Plot boundaries, neighboring structures, roads, overhead lines",
  "structuralRecommendations": ["Key engineering checks based on site conditions"],
  "safetyHazards": ["Specific visible safety hazards"],
  "estimatedFoundationType": "Recommended footing type and brief justification",
  "confidenceNotes": "What is clearly visible vs what requires on-site soil testing"
}`;
}

// ─── Multi-API Consensus Orchestration ────────────────────────────────────────
export async function analyzeSiteServer({ images = [], specs, siteLocation = null }) {
    const status = getAiStatus();
    if (status.configuredCount === 0) {
        const err = new Error(
            'No AI API keys are configured on the server. Add GEMINI_API_KEY, OPENAI_API_KEY, GROQ_API_KEY, or optional ANTHROPIC_API_KEY in Settings > Secrets, then test them in AI Engines.',
        );
        err.status = 503;
        throw err;
    }

    const hasDronePhoto = images.some((img) => img.side === 'drone');
    const fullPrompt = buildEngineeringPrompt({ specs, siteLocation, hasDronePhoto });
    const auditPrompt = buildVisionAuditPrompt({ specs, siteLocation });
    const sysJson = 'You are a Senior Structural Engineer. Output valid JSON only matching the requested schema.';

    // Phase 1: Run all configured providers independently in parallel
    const providerTasks = [];
    const providerResults = {};

    const track = async (provider, fn) => {
        const start = Date.now();
        try {
            const out = await fn();
            providerResults[provider] = {
                ok: true,
                model: out.model,
                latencyMs: Date.now() - start,
            };
            return { provider, ...out };
        } catch (err) {
            const message = sanitizeErrorMessage(err);
            providerResults[provider] = {
                ok: false,
                model: null,
                latencyMs: Date.now() - start,
                error: message,
            };
            console.warn(`AI provider ${provider} failed during analysis:`, message);
            return null;
        }
    };

    if (status.geminiConfigured) {
        providerTasks.push(track('gemini', () => callGemini({ prompt: fullPrompt, images, jsonMode: true, systemInstruction: sysJson })));
    }
    if (status.openaiConfigured) {
        providerTasks.push(track('openai', () => callOpenAI({
            prompt: status.geminiConfigured ? auditPrompt : fullPrompt,
            images,
            jsonMode: true,
            systemInstruction: sysJson,
            maxTokens: status.geminiConfigured ? 2048 : 4096,
        })));
    }
    if (status.groqConfigured) {
        providerTasks.push(track('groq', () => callGroq({
            prompt: status.geminiConfigured || status.openaiConfigured ? auditPrompt : fullPrompt,
            images,
            jsonMode: true,
            systemInstruction: sysJson,
            maxTokens: status.geminiConfigured || status.openaiConfigured ? 2048 : 4096,
        })));
    }
    if (status.claudeConfigured) {
        providerTasks.push(track('claude', () => callClaude({
            prompt: status.geminiConfigured || status.openaiConfigured ? auditPrompt : fullPrompt,
            images,
            jsonMode: true,
            systemInstruction: sysJson,
            maxTokens: status.geminiConfigured || status.openaiConfigured ? 2048 : 4096,
        })));
    }

    const settled = (await Promise.all(providerTasks)).filter(Boolean);

    if (settled.length === 0) {
        const errors = Object.entries(providerResults)
            .filter(([, r]) => !r.ok)
            .map(([id, r]) => `${PROVIDER_META[id].name}: ${r.error}`)
            .join(' | ');
        const err = new Error(`All configured AI providers failed. ${errors}`);
        err.status = 502;
        throw err;
    }

    // Choose the best primary full-schema draft (prefer Gemini -> OpenAI -> Claude -> Groq)
    const primaryOrder = ['gemini', 'openai', 'claude', 'groq'];
    const fullDraftCandidates = settled.filter((r) => r.data?.siteAssessment && r.data?.foundationEngineering);
    const primary = primaryOrder
        .map((id) => fullDraftCandidates.find((c) => c.provider === id))
        .find(Boolean) || settled[0];

    const secondaryAudits = settled
        .filter((r) => r.provider !== primary.provider)
        .map((r) => ({ provider: r.provider, model: r.model, notes: r.data }));

    const activeProviders = settled.map((r) => r.provider);

    // Phase 2: If multiple providers succeeded, run a consensus merge for highest accuracy
    if (secondaryAudits.length > 0 && primary.data?.siteAssessment) {
        const mergePrompt = `You are a Principal Structural Engineer synthesizing ${settled.length} independent AI engineering reviews into one final, highest-accuracy construction blueprint JSON.

Rules:
- Keep the EXACT JSON schema from the Primary Engineering Draft (all top-level keys and nested keys).
- Reconcile any differences using conservative, code-compliant engineering judgment (IS 456, ACI 318, Eurocodes).
- Enrich siteAssessment, foundationEngineering, concreteMixDesign, safetyWarnings, and stepByStepGuide with unique photo observations and structural checks from the independent audits.
- Keep material quantities mathematically realistic for ${specs.length}x${specs.width} ${specs.unit}, ${specs.floors} floor(s).
- Output ONLY valid JSON. No markdown.

Primary Engineering Draft (${primary.provider}):
${JSON.stringify(primary.data)}

Independent Multi-AI Audits:
${JSON.stringify(secondaryAudits)}`;

        // Preferred merge order: Claude (best reviewer if set) -> Groq (fastest) -> OpenAI -> Gemini
        const mergeCandidates = [
            { id: 'claude', enabled: status.claudeConfigured, fn: () => callClaude({ prompt: mergePrompt, jsonMode: true, systemInstruction: sysJson, maxTokens: 8192 }) },
            { id: 'groq', enabled: status.groqConfigured, fn: () => callGroq({ prompt: mergePrompt, jsonMode: true, systemInstruction: sysJson, maxTokens: 8192 }) },
            { id: 'openai', enabled: status.openaiConfigured, fn: () => callOpenAI({ prompt: mergePrompt, jsonMode: true, systemInstruction: sysJson, maxTokens: 8192 }) },
            { id: 'gemini', enabled: status.geminiConfigured, fn: () => callGemini({ prompt: mergePrompt, jsonMode: true, systemInstruction: sysJson }) },
        ].filter((c) => c.enabled);

        for (const merger of mergeCandidates) {
            try {
                const merged = await merger.fn();
                if (merged?.data?.siteAssessment && merged?.data?.foundationEngineering) {
                    return {
                        ...merged.data,
                        _dualAi: activeProviders.length >= 2,
                        _multiAi: activeProviders.length >= 2,
                        _providers: activeProviders,
                        _mergedBy: merger.id,
                        _providerResults: providerResults,
                    };
                }
            } catch (err) {
                console.warn(`Consensus merge via ${merger.id} failed:`, sanitizeErrorMessage(err));
            }
        }
    }

    return {
        ...primary.data,
        _dualAi: activeProviders.length >= 2,
        _multiAi: activeProviders.length >= 2,
        _providers: activeProviders,
        _mergedBy: null,
        _providerResults: providerResults,
    };
}

export async function refineBlueprintServer({ currentAnalysis, feedback, specs }) {
    const status = getAiStatus();
    if (status.configuredCount === 0) {
        const err = new Error('No AI API keys are configured on the server. Add keys in Settings > Secrets.');
        err.status = 503;
        throw err;
    }

    const prompt = `You are an expert Structural Engineer. Update the previous construction blueprint JSON to incorporate the user's feedback. If a requested change is unsafe or against engineering rules, explain why in "safetyWarnings" and provide the safest alternative. Return ONLY the full updated JSON object with the exact same structure.

**User Feedback:** "${String(feedback).slice(0, 2000)}"
**Building:** ${specs.length}x${specs.width} ${specs.unit} (${specs.floors} floors), ${specs.wallType} (${specs.wallThickness}mm)
**Current Blueprint JSON:**
${JSON.stringify(currentAnalysis)}`;

    const sysJson = 'Return valid JSON only matching the existing blueprint schema.';
    const chain = [
        { id: 'claude', enabled: status.claudeConfigured, fn: () => callClaude({ prompt, jsonMode: true, systemInstruction: sysJson, maxTokens: 8192 }) },
        { id: 'groq', enabled: status.groqConfigured, fn: () => callGroq({ prompt, jsonMode: true, systemInstruction: sysJson, maxTokens: 8192 }) },
        { id: 'openai', enabled: status.openaiConfigured, fn: () => callOpenAI({ prompt, jsonMode: true, systemInstruction: sysJson, maxTokens: 8192 }) },
        { id: 'gemini', enabled: status.geminiConfigured, fn: () => callGemini({ prompt, jsonMode: true, systemInstruction: sysJson }) },
    ].filter((c) => c.enabled);

    let lastErr = null;
    for (const provider of chain) {
        try {
            const result = await provider.fn();
            return {
                ...result.data,
                _refinedBy: provider.id,
            };
        } catch (err) {
            lastErr = err;
            console.warn(`Refine via ${provider.id} failed:`, sanitizeErrorMessage(err));
        }
    }

    throw lastErr || new Error('All configured AI providers failed during refinement.');
}
