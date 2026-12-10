/**
 * command-purpose: show what each bash command is for, inside its tool box.
 *
 * Adds a required `purpose` field to the built-in `bash` tool: one plain-English
 * sentence on what the command as a whole is trying to achieve. The box then
 * reads like an annotated terminal:
 *
 *   # Check how long the PC has been on and how busy it is (read-only)
 *   $ uptime
 *
 * Execution is the built-in bash; only the schema and the header line change.
 */
import { createBashToolDefinition, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Container, Text } from "@earendil-works/pi-tui";
import { Type } from "typebox";

const PURPOSE_TOOLS = new Set(["bash"]);

type PurposeBox = Container & { inner?: unknown };

export default function (pi: ExtensionAPI) {
	const bash = createBashToolDefinition(process.cwd());

	pi.registerTool({
		...bash,
		description: `${bash.description} State the command's purpose in \`purpose\`; it is shown above the command.`,
		promptSnippet: bash.promptSnippet,
		promptGuidelines: [
			...(bash.promptGuidelines ?? []),
			"Fill bash's purpose with one plain-English sentence on what the command as a whole is trying to achieve, not a breakdown of its parts, ending with (read-only) or (changes …) naming what changes. Example: \"Check how long the PC has been on and how busy it is (read-only)\".",
		],
		parameters: Type.Object({
			purpose: Type.String({
				description:
					"One plain-English sentence: what this command as a whole is trying to achieve, ending with (read-only) or (changes …). Shown to the user above the command.",
			}),
			...bash.parameters.properties,
		}),
		// Old sessions and scripts call bash without a purpose: let them through.
		prepareArguments(args) {
			const input = (args ?? {}) as Record<string, unknown>;
			return (typeof input.purpose === "string" ? input : { ...input, purpose: "" }) as never;
		},
		async execute(toolCallId, { purpose: _purpose, ...params }, signal, onUpdate, ctx) {
			return bash.execute(toolCallId, params, signal, onUpdate, ctx);
		},
	});

	// Draw the purpose as a comment line above the normal `$ command` header.
	pi.registerToolRenderer((toolName, next) => {
		const base = next();
		if (!PURPOSE_TOOLS.has(toolName) || !base?.renderCall) return base;
		const renderInner = base.renderCall;
		return {
			...base,
			renderCall(args, theme, context) {
				const box = (context.lastComponent as PurposeBox | undefined) ?? (new Container() as PurposeBox);
				// The built-in header reuses its own component between redraws; hand it back.
				const inner = renderInner(args, theme, { ...context, lastComponent: box.inner as never });
				box.inner = inner;
				box.clear();
				const purpose = typeof args?.purpose === "string" ? args.purpose.trim() : "";
				if (purpose) box.addChild(new Text(theme.fg("accent", theme.italic(`# ${purpose}`)), 0, 0));
				box.addChild(inner);
				box.invalidate();
				return box;
			},
		};
	});
}
