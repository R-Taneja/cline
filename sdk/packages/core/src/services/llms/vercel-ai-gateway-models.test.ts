import { describe, expect, it } from "vitest";
import { parseVercelAiGatewayAccountModels } from "./vercel-ai-gateway-models";

describe("parseVercelAiGatewayAccountModels", () => {
	it("keeps only account rows the gateway labels as language models", () => {
		const models = parseVercelAiGatewayAccountModels({
			object: "list",
			data: [
				{ id: "vmc/team-alias", owned_by: "virtual", type: "language" },
				{
					id: "vmc/team-alias-with-kind",
					owned_by: "virtual",
					kind: "alias",
					type: "language",
				},
				{
					id: "router/team-router",
					owned_by: "router",
					kind: "router",
					type: "language",
				},
				{ id: "private/team-model", owned_by: "private", type: "language" },
				{
					id: "vercel/auto",
					owned_by: "vercel",
					kind: "router",
					type: "language",
				},
				{
					id: "vmc/unproven-alias",
					owned_by: "virtual",
					kind: "alias",
					type: "virtual",
				},
				{
					id: "router/unproven-router",
					owned_by: "router",
					kind: "router",
					type: "router",
				},
				{
					id: "private/team-embedding",
					owned_by: "private",
					type: "embedding",
				},
				{ id: "vmc/untyped", owned_by: "virtual" },
				{ id: "  ", owned_by: "virtual", type: "language" },
				{ owned_by: "virtual", type: "language" },
				"vmc/bare-string",
				null,
			],
		});

		expect(Object.keys(models)).toEqual([
			"vmc/team-alias",
			"vmc/team-alias-with-kind",
			"router/team-router",
			"private/team-model",
			"vercel/auto",
		]);
	});

	it("skips public catalog rows, which the bundled catalog owns", () => {
		const models = parseVercelAiGatewayAccountModels({
			data: [
				{
					id: "anthropic/claude-sonnet-4.6",
					owned_by: "anthropic",
					type: "language",
					tags: ["tool-use"],
				},
				{
					id: "openai/o1",
					owned_by: "openai",
					type: "language",
					deprecated_at: 1_790_000_000,
				},
				{ id: "morph/morph-v3-fast", owned_by: "morph", type: "language" },
				{ id: "vercel/v0-1.5-md", owned_by: "vercel", type: "language" },
			],
		});

		expect(models).toEqual({});
	});

	it("maps row metadata onto model info", () => {
		const models = parseVercelAiGatewayAccountModels({
			data: [
				{
					id: "private/team-model",
					object: "model",
					created: 1_788_328_968,
					released: 1_771_286_400,
					owned_by: "private",
					type: "language",
					name: "Team Model",
					description: "Fine-tuned for the team",
					context_window: 400_000,
					max_tokens: 128_000,
					modalities: {
						input: ["text", "image", "pdf", "hologram"],
						output: ["text"],
					},
					tags: [
						"tool-use",
						"reasoning",
						"vision",
						"file-input",
						"implicit-caching",
						"structured-output",
						"web-search",
					],
					temperature: true,
					reasoning_options: [
						{ type: "toggle" },
						{ type: "effort", values: ["low", "high"] },
						{ type: "unknown-control" },
					],
					pricing: {
						input: "0.000003",
						output: "0.000015",
						input_cache_read: "0.0000003",
						input_cache_write: "0.00000375",
						web_search: "10",
					},
				},
			],
		});

		expect(models["private/team-model"]).toEqual({
			id: "private/team-model",
			name: "Team Model",
			description: "Fine-tuned for the team",
			contextWindow: 400_000,
			maxInputTokens: 400_000,
			maxTokens: 128_000,
			capabilities: [
				"tools",
				"reasoning",
				"images",
				"files",
				"prompt-cache",
				"structured_output",
				"temperature",
			],
			modalities: { input: ["text", "image", "pdf"], output: ["text"] },
			reasoningOptions: [
				{ type: "toggle" },
				{ type: "effort", values: ["low", "high"] },
			],
			pricing: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
			releaseDate: "2026-02-17",
		});
	});

	it("leaves pricing unset on virtual model and router rows", () => {
		const models = parseVercelAiGatewayAccountModels({
			data: [
				{
					id: "vmc/team-alias",
					owned_by: "virtual",
					type: "language",
					kind: "alias",
					model_slug: "openai/gpt-5-nano",
					context_window: 400_000,
					max_tokens: 128_000,
					tags: ["tool-use", "reasoning"],
				},
				{
					id: "router/team-router",
					owned_by: "router",
					type: "language",
					kind: "router",
					models: ["openai/gpt-oss-120b", "openai/gpt-4o-mini"],
					context_window: 128_000,
					max_tokens: 16_384,
					supported_parameters: ["max_tokens", "temperature", "tools"],
					tags: ["tool-use"],
				},
			],
		});

		expect(models["vmc/team-alias"]).toEqual({
			id: "vmc/team-alias",
			name: "vmc/team-alias",
			contextWindow: 400_000,
			maxInputTokens: 400_000,
			maxTokens: 128_000,
			capabilities: ["tools", "reasoning"],
		});
		expect(models["router/team-router"]?.pricing).toBeUndefined();
		expect(models["router/team-router"]?.capabilities).toEqual([
			"tools",
			"temperature",
		]);
	});

	it("drops malformed metadata instead of failing the row", () => {
		const models = parseVercelAiGatewayAccountModels({
			data: [
				{
					id: "vmc/odd-row",
					owned_by: "virtual",
					type: "language",
					name: 42,
					context_window: "big",
					max_tokens: -1,
					tags: null,
					modalities: { input: ["text"], output: [] },
					reasoning_options: "toggle",
					pricing: { input: "free", output: "-0.1" },
					released: "yesterday",
				},
			],
		});

		expect(models["vmc/odd-row"]).toEqual({
			id: "vmc/odd-row",
			name: "vmc/odd-row",
		});
	});

	it.each([
		["a missing payload", undefined],
		["a null payload", null],
		["a string payload", "models"],
		["an array payload", []],
		["an object without data", {}],
		["a non-array data field", { data: "rows" }],
	])("returns no models for %s", (_label, payload) => {
		expect(parseVercelAiGatewayAccountModels(payload)).toEqual({});
	});
});
