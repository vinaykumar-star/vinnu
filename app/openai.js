const { WhisperGateway } = require("./vercel");
const { events } = require("./chat-stream");
const { tool } = require("./commands");

// OpenAI's current models only call tools through the Responses API. The rest
// of a request is the same as for the other services, so translate both ways.
function input(messages) {
  return messages.flatMap((message) => {
    const { role, content } = message;
    if (role === "system") return [];
    if (role === "tool")
      return {
        type: "function_call_output",
        call_id: message.tool_call_id,
        output: content,
      };
    // Replay every item, including encrypted reasoning, in its original order.
    if (message.output) return message.output;
    if (role === "assistant") return { role, content };
    return {
      role,
      content:
        typeof content === "string"
          ? content
          : content.map((part) =>
              part.type === "image_url"
                ? { type: "input_image", image_url: part.image_url.url }
                : { type: "input_text", text: part.text },
            ),
    };
  });
}

async function readResponse(response, signal, onText) {
  let text = "";
  for await (const event of events(response.body, signal)) {
    if (event?.type === "response.output_text.delta") {
      if (typeof event.delta !== "string") break;
      text += event.delta;
      onText?.(text);
    }
    if (
      ["response.failed", "response.incomplete", "error"].includes(event?.type)
    )
      throw Error("The model stream failed.");
    if (event?.type !== "response.completed") continue;
    const output = event.response?.output;
    if (event.response?.status !== "completed" || !Array.isArray(output)) break;
    const calls = output.filter((item) => item?.type === "function_call");
    if (calls.some((call) => call.status && call.status !== "completed")) break;
    const parts = output
      .filter((item) => item?.type === "message")
      .flatMap((item) => (Array.isArray(item.content) ? item.content : []));
    const content = parts
      .filter((part) => part?.type === "output_text")
      .map((part) => part.text)
      .join("");
    const refusal = parts.find((part) => part?.type === "refusal")?.refusal;
    return {
      role: "assistant",
      content: content || refusal || null,
      output,
      ...(calls.length
        ? {
            tool_calls: calls.map((call) => ({
              id: call.call_id,
              type: "function",
              function: { name: call.name, arguments: call.arguments },
            })),
          }
        : {}),
    };
  }
  // The stream ended early. Never act on part of a reply.
  throw Error("The model sent an invalid response.");
}

class OpenAI extends WhisperGateway {
  static label = "OpenAI";
  static endpoint = "https://api.openai.com/v1/responses";
  constructor(...args) {
    super(...args);
    if (this.openaiAudio === true)
      this.speech.useCloudTranscription((audio, signal) =>
        this.transcribe(audio, signal),
      );
  }
  async voiceReady() {
    if (!this.speech.cloud) return super.voiceReady();
    if (!this.key) throw Error("Check your OpenAI API key.");
  }
  async transcribe(audio, signal) {
    signal.throwIfAborted();
    const prefix = "data:audio/wav;base64,";
    if (!this.speech.cloud || !this.key || !audio?.startsWith(prefix))
      throw Error("Invalid voice request.");
    const bytes = Buffer.from(audio.slice(prefix.length), "base64");
    if (
      bytes.length <= 44 ||
      bytes.length > 44 + 30 * 32000 ||
      bytes.toString("ascii", 0, 4) !== "RIFF" ||
      bytes.toString("ascii", 8, 12) !== "WAVE"
    )
      throw Error("Invalid voice clip.");
    const body = new FormData();
    body.append("model", "gpt-transcribe");
    body.append(
      "file",
      new Blob([bytes], { type: "audio/wav" }),
      "command.wav",
    );
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
    const response = await this.request(
      "https://api.openai.com/v1/audio/transcriptions",
      {
        method: "POST",
        headers: { Authorization: "Bearer " + this.key },
        redirect: "error",
        signal: deadline,
        body,
      },
    ).catch((error) => {
      signal.throwIfAborted();
      throw Error(this.failure(error));
    });
    deadline.throwIfAborted();
    if (!response.ok) {
      const reason =
        {
          401: "Check your OpenAI API key.",
          403: "This project cannot use OpenAI transcription.",
          404: "OpenAI transcription is unavailable for this project.",
          429: "Check your OpenAI API credits and rate limits.",
        }[response.status] ||
        "OpenAI transcription failed (" + response.status + ").";
      throw Error(
        reason + " For offline speech, turn off OpenAI transcription in Voice.",
      );
    }
    const data = await response.json().catch(() => null);
    deadline.throwIfAborted();
    if (typeof data?.text !== "string" || data.text.length > 5000)
      throw Error("Invalid OpenAI transcript.");
    return data.text.trim();
  }
  payload(messages, dialogue) {
    const { name, description, parameters } = tool;
    return {
      model: this.model,
      stream: true,
      // Ask OpenAI not to keep the screenshots and replies.
      store: false,
      reasoning: { effort: "low" },
      parallel_tool_calls: false,
      instructions: messages.find(({ role }) => role === "system")?.content,
      input: input(messages),
      tools: dialogue
        ? undefined
        : [{ type: "function", name, description, parameters, strict: false }],
    };
  }
  read(response, signal, onText) {
    return readResponse(response, signal, onText);
  }
}

// Google's quick models, without sending them your voice.
class Google extends WhisperGateway {
  static stream = true;
  static label = "Google";
  static endpoint =
    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
  options() {
    return { reasoning_effort: "low" };
  }
}
module.exports = { OpenAI, Google, input, readResponse };
