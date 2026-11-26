export type ChatErrorCopy = {
  title: string;
  body: string;
  canRetry: boolean;
  needsSignIn: boolean;
};

/**
 * Plain-language copy for every failure the chat endpoint (or the client) can
 * produce. Codes mirror ErrorCode in src/lib/api/errors.ts plus client-side codes.
 */
export function describeChatError(code: string, serverMessage?: string): ChatErrorCopy {
  switch (code) {
    case "PREVIEW_MODE":
      return {
        title: "Replies are off in preview mode",
        body: "Add your Supabase and an AI provider key to .env.local to chat for real. Everything else in the interface works as normal.",
        canRetry: false,
        needsSignIn: false,
      };
    case "GEMINI_MISSING":
      return {
        title: "Orrera AI isn't configured yet",
        body: "Set an AI provider key in .env.local and restart the dev server, then retry.",
        canRetry: true,
        needsSignIn: false,
      };
    case "UNSUPPORTED_MODEL":
      return {
        title: "That model isn't available",
        body: "Choose one of the models listed in the composer, then try again.",
        canRetry: false,
        needsSignIn: false,
      };
    case "UNAUTHORIZED":
      return {
        title: "You're signed out",
        body: "Sign in to continue this conversation. Your messages stay in this browser.",
        canRetry: false,
        needsSignIn: true,
      };
    case "RATE_LIMITED":
      return {
        title: "Too many requests",
        body: "You're sending messages quickly. Wait a moment, then retry.",
        canRetry: true,
        needsSignIn: false,
      };
    case "RATE_LIMIT_UNAVAILABLE":
      return {
        title: "Request protection is unavailable",
        body: "The service could not check this request safely. Try again shortly.",
        canRetry: true,
        needsSignIn: false,
      };
    case "AI_QUOTA":
    case "AI_UNAVAILABLE":
      return {
        title: "The AI service is busy",
        body: serverMessage || "Please try again shortly.",
        canRetry: true,
        needsSignIn: false,
      };
    case "AI_TIMEOUT":
    case "STREAM_INTERRUPTED":
    case "STREAM_MALFORMED":
      return {
        title: "The response was interrupted",
        body: serverMessage || "The AI service took too long to respond. Please retry.",
        canRetry: true,
        needsSignIn: false,
      };
    case "AI_REJECTED":
      return {
        title: "That request couldn't be processed",
        body: "The model declined this input. Try rephrasing, or shorten the conversation.",
        canRetry: true,
        needsSignIn: false,
      };
    case "FILE_PROCESSING":
      return {
        title: "A file could not be analyzed",
        body: serverMessage || "Check that the file is valid and try again.",
        canRetry: true,
        needsSignIn: false,
      };
    case "FILES_REQUIRE_AUTH":
      return {
        title: "Sign in to analyze files",
        body: serverMessage || "Files are stored in your private account library.",
        canRetry: false,
        needsSignIn: true,
      };
    case "TOO_MANY_ATTACHMENTS":
      return {
        title: "Too many files for one request",
        body: serverMessage || "Remove some files and try again.",
        canRetry: false,
        needsSignIn: false,
      };
    case "CONFIGURATION":
      return {
        title: "The AI service isn't set up correctly",
        body: "Check the AI provider keys and model IDs in .env.local, then retry.",
        canRetry: true,
        needsSignIn: false,
      };
    case "NETWORK":
      return {
        title: "Can't reach the server",
        body: "Check your connection, then retry.",
        canRetry: true,
        needsSignIn: false,
      };
    case "PAYLOAD_TOO_LARGE":
    case "VALIDATION_FAILED":
      return {
        title: "This conversation is too long to send",
        body: "Start a new chat, or shorten the last message.",
        canRetry: false,
        needsSignIn: false,
      };
    case "EMPTY_RESPONSE":
      return {
        title: "The model returned nothing",
        body: "This can happen with filtered or very short prompts. Retry, or rephrase.",
        canRetry: true,
        needsSignIn: false,
      };
    default:
      return {
        title: "Something went wrong",
        body: serverMessage || "Please try again.",
        canRetry: true,
        needsSignIn: false,
      };
  }
}
