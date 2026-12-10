import { type ModelInfo, ModelReasoningOptionSchema } from "@cline/shared";

export const VERCEL_AI_GATEWAY_ACCOUNT_MODELS_URL =
	"https://ai-gateway.vercel.sh/coding-agent/v1/models";

export function parseVercelAiGatewayAccountModels(
	payload: unknown,
): Record<string, ModelInfo> {
	const rows =
		isRecord(payload) && Array.isArray(payload.data) ? payload.data : [];
	const models: Record<string, ModelInfo> = {};
	for (const row of rows) {
		if (!isRecord(row) || row.type !== "language" || !isAccountRow(row)) {
			continue;
		}
		const id = readString(row.id);
		if (!id) {
			continue;
		}
		models[id] = toModelInfo(id, row);
	}
	return models;
}

type ModelCapability = NonNullable<ModelInfo["capabilities"]>[number];
type ModelModalities = NonNullable<ModelInfo["modalities"]>;
type ModelModality = ModelModalities["input"][number];

const ACCOUNT_ROW_OWNERS: ReadonlySet<unknown> = new Set([
	"private",
	"router",
	"virtual",
]);

const TAG_CAPABILITIES: Record<string, ModelCapability> = {
	"tool-use": "tools",
	reasoning: "reasoning",
	vision: "images",
	"file-input": "files",
	"video-input": "video",
	"implicit-caching": "prompt-cache",
	"explicit-caching": "prompt-cache",
	"structured-output": "structured_output",
};

const MODALITIES: ReadonlySet<string> = new Set<ModelModality>([
	"text",
	"image",
	"audio",
	"video",
	"pdf",
]);

const USD_PER_TOKEN_TO_PER_MILLION = 1_000_000;

function isAccountRow(row: Record<string, unknown>): boolean {
	return ACCOUNT_ROW_OWNERS.has(row.owned_by) || typeof row.kind === "string";
}

function toModelInfo(id: string, row: Record<string, unknown>): ModelInfo {
	const contextWindow = readPositiveNumber(row.context_window);
	const capabilities = readCapabilities(row);
	const modalities = readModalities(row.modalities);
	const reasoningOptions = readReasoningOptions(row.reasoning_options);
	const pricing = readPricing(row.pricing);
	const releaseDate = readReleaseDate(row.released);
	return {
		id,
		name: readString(row.name) ?? id,
		description: readString(row.description),
		contextWindow,
		maxInputTokens: contextWindow,
		maxTokens: readPositiveNumber(row.max_tokens),
		...(capabilities.length > 0 ? { capabilities } : {}),
		...(modalities ? { modalities } : {}),
		...(reasoningOptions.length > 0 ? { reasoningOptions } : {}),
		...(pricing ? { pricing } : {}),
		...(releaseDate ? { releaseDate } : {}),
	};
}

function readCapabilities(row: Record<string, unknown>): ModelCapability[] {
	const capabilities = new Set<ModelCapability>();
	for (const tag of readStringArray(row.tags)) {
		const capability = TAG_CAPABILITIES[tag];
		if (capability) {
			capabilities.add(capability);
		}
	}
	if (
		row.temperature === true ||
		readStringArray(row.supported_parameters).includes("temperature")
	) {
		capabilities.add("temperature");
	}
	return [...capabilities];
}

function readModalities(value: unknown): ModelModalities | undefined {
	if (!isRecord(value)) {
		return undefined;
	}
	const input = readStringArray(value.input).filter(isModality);
	const output = readStringArray(value.output).filter(isModality);
	return input.length > 0 && output.length > 0 ? { input, output } : undefined;
}

function readReasoningOptions(
	value: unknown,
): NonNullable<ModelInfo["reasoningOptions"]> {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.flatMap((option) => {
		const parsed = ModelReasoningOptionSchema.safeParse(option);
		return parsed.success ? [parsed.data] : [];
	});
}

function readPricing(value: unknown): ModelInfo["pricing"] {
	if (!isRecord(value)) {
		return undefined;
	}
	const pricing = {
		input: readPerMillionPrice(value.input),
		output: readPerMillionPrice(value.output),
		cacheRead: readPerMillionPrice(value.input_cache_read),
		cacheWrite: readPerMillionPrice(value.input_cache_write),
	};
	return pricing.input !== undefined || pricing.output !== undefined
		? pricing
		: undefined;
}

function readPerMillionPrice(value: unknown): number | undefined {
	const perToken =
		typeof value === "string" && value.trim() ? Number(value) : value;
	if (
		typeof perToken !== "number" ||
		!Number.isFinite(perToken) ||
		perToken < 0
	) {
		return undefined;
	}
	return Number((perToken * USD_PER_TOKEN_TO_PER_MILLION).toPrecision(12));
}

function readReleaseDate(value: unknown): string | undefined {
	const seconds = readPositiveNumber(value);
	return seconds === undefined
		? undefined
		: new Date(seconds * 1000).toISOString().slice(0, 10);
}

function readPositiveNumber(value: unknown): number | undefined {
	return typeof value === "number" && Number.isFinite(value) && value > 0
		? value
		: undefined;
}

function readString(value: unknown): string | undefined {
	if (typeof value !== "string") {
		return undefined;
	}
	const trimmed = value.trim();
	return trimmed ? trimmed : undefined;
}

function readStringArray(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((entry): entry is string => typeof entry === "string")
		: [];
}

function isModality(value: string): value is ModelModality {
	return MODALITIES.has(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
