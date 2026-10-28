import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { laravel } from "./laravel.js";

// Reads ANTHROPIC_API_KEY (or an `ant auth login` profile) from the environment.
const client = new Anthropic();

const MODEL = process.env.CLAUDE_MODEL ?? "claude-opus-5-5";
// Server-side refusal fallback: if a safety classifier declines, the API
// re-runs the request on a suitable fallback model inside the same call.
const FALLBACK = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" };

const STATUS = ["todo", "in_progress", "done"];
const PRIORITY = ["low", "medium", "high"];

// ---------------------------------------------------------------------------
// 1. Goal breakdown: turn a vague goal into concrete, actionable subtasks.
// ---------------------------------------------------------------------------

const BreakdownSchema = z.object({
  tasks: z
    .array(
      z.object({
        title: z.string().describe("Short imperative title, max ~80 chars"),
        description: z.string().describe("One or two sentences on what done looks like"),
        priority: z.enum(PRIORITY),
        due_in_days: z.number().int().describe("Suggested days from today until due"),
      }),
    )
    .describe("Between 3 and 8 subtasks, in the order they should be done"),
});

const BREAKDOWN_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tasks"],
  properties: {
    tasks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "description", "priority", "due_in_days"],
        properties: {
          title: { type: "string" },
          description: { type: "string" },
          priority: { type: "string", enum: PRIORITY },
          due_in_days: { type: "integer" },
        },
      },
    },
  },
};

export async function breakdownGoal(goal) {
  const response = await client.beta.messages.create({
    ...FALLBACK,
    model: MODEL,
    max_tokens: 16000,
    output_config: {
      effort: "medium",
      format: { type: "json_schema", schema: BREAKDOWN_JSON_SCHEMA },
    },
    system:
      "You are a pragmatic project planner. Break the user's goal into 3-8 concrete, " +
      "independently checkable subtasks, ordered by when they should be done. " +
      "Titles are short and start with a verb. Pick realistic priorities and due dates.",
    messages: [{ role: "user", content: goal }],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("The AI declined to plan this goal.");
  }
  const text = response.content.find((b) => b.type === "text")?.text ?? "";
  return BreakdownSchema.parse(JSON.parse(text)).tasks;
}

// ---------------------------------------------------------------------------
// 2. Assistant chat: streams answers and can read/create/update the user's
//    tasks through Laravel using tools.
// ---------------------------------------------------------------------------

const TOOLS = [
  {
    name: "list_tasks",
    description:
      "List all of the user's tasks with id, title, description, status, priority and due_date. " +
      "Call this before answering questions about the user's tasks or before updating one.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "create_task",
    description: "Create a new task for the user.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["title"],
      properties: {
        title: { type: "string" },
        description: { type: "string" },
        priority: { type: "string", enum: PRIORITY },
        due_date: { type: "string", description: "YYYY-MM-DD" },
      },
    },
  },
  {
    name: "update_task",
    description: "Update fields of an existing task, e.g. mark it done or change its priority.",
    input_schema: {
      type: "object",
      additionalProperties: false,
      required: ["id"],
      properties: {
        id: { type: "integer" },
        title: { type: "string" },
        description: { type: "string" },
        status: { type: "string", enum: STATUS },
        priority: { type: "string", enum: PRIORITY },
        due_date: { type: "string", description: "YYYY-MM-DD" },
      },
    },
  },
].map((tool) => ({ ...tool, eager_input_streaming: true }));

// With eager input streaming the API no longer validates tool input, so we do.
const TOOL_INPUTS = {
  list_tasks: z.object({}).strict(),
  create_task: z
    .object({
      title: z.string().min(1),
      description: z.string().optional(),
      priority: z.enum(PRIORITY).optional(),
      due_date: z.string().optional(),
    })
    .strict(),
  update_task: z
    .object({
      id: z.number().int(),
      title: z.string().optional(),
      description: z.string().optional(),
      status: z.enum(STATUS).optional(),
      priority: z.enum(PRIORITY).optional(),
      due_date: z.string().optional(),
    })
    .strict(),
};

async function runTool(token, block) {
  const schema = TOOL_INPUTS[block.name];
  const parsed = schema?.safeParse(block.input);
  if (!parsed?.success) {
    return toolResult(block, `Invalid input: ${parsed?.error.message ?? "unknown tool"}`, true);
  }
  try {
    const input = parsed.data;
    switch (block.name) {
      case "list_tasks":
        return toolResult(block, JSON.stringify(await laravel.listTasks(token)));
      case "create_task":
        return toolResult(block, JSON.stringify(await laravel.createTask(token, input)));
      case "update_task": {
        const { id, ...changes } = input;
        return toolResult(block, JSON.stringify(await laravel.updateTask(token, id, changes)));
      }
    }
  } catch (err) {
    return toolResult(block, `Tool failed: ${err.message}`, true);
  }
}

const toolResult = (block, content, isError = false) => ({
  type: "tool_result",
  tool_use_id: block.id,
  content,
  ...(isError && { is_error: true }),
});

const systemPrompt = () =>
  "You are TaskFlow's assistant. You help the user plan, prioritise and manage their tasks. " +
  "Use the tools to look at and change their tasks; never invent task ids. " +
  "Be concise and practical. When you change tasks, say briefly what you changed. " +
  `Today's date is ${new Date().toISOString().slice(0, 10)}.`;

// Conversations live in memory, keyed by user, and are only ever appended to
// (the API requires earlier turns, including thinking blocks, to stay unchanged).
const conversations = new Map();
const MAX_TOOL_ROUNDS = 8;

export function resetConversation(userId) {
  conversations.delete(userId);
}

/**
 * Streams one assistant turn. `emit` receives events:
 *   {type:"text", text} | {type:"tool", name} | {type:"done"} | {type:"error", message}
 */
export async function chat({ userId, token, message, emit }) {
  const history = conversations.get(userId) ?? [];
  // Work on a copy so a failed turn never leaves a half-finished history behind.
  const messages = [...history, { role: "user", content: message }];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const stream = client.beta.messages.stream({
      ...FALLBACK,
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: "low" },
      system: systemPrompt(),
      tools: TOOLS,
      messages,
    });
    stream.on("text", (text) => emit({ type: "text", text }));

    const response = await stream.finalMessage();
    messages.push({ role: "assistant", content: response.content });

    if (response.stop_reason === "refusal") {
      emit({ type: "error", message: "The assistant declined to answer that." });
      return; // don't persist a refused turn
    }
    if (response.stop_reason === "max_tokens") {
      emit({ type: "error", message: "The reply was cut off (too long)." });
      return;
    }
    if (response.stop_reason !== "tool_use") break;

    const toolUses = response.content.filter((b) => b.type === "tool_use");
    toolUses.forEach((b) => emit({ type: "tool", name: b.name }));
    // All results go back in a single user message.
    const results = await Promise.all(toolUses.map((b) => runTool(token, b)));
    messages.push({ role: "user", content: results });
  }

  conversations.set(userId, messages);
  emit({ type: "done" });
}
