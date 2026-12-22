import type { CommandError } from "@/core/model/session-command";

export function errorMessage(error: CommandError): string {
  switch (error.type) {
    case "page-restricted":
      return "Chrome does not allow recording this page. Open a website and try again.";
    case "session-active":
      return "A session is already being recorded. Stop it before starting another one.";
    case "session-missing":
      return "This session no longer exists.";
    case "invalid-transition":
      return "That action is not available in the current state of the session.";
    case "connection-failed":
      return `Could not connect to the tab. Chrome says: ${error.message}`;
    case "invalid-message":
      return "The extension did not understand the request. Reload it from chrome://extensions.";
    case "unexpected":
      return `Something went wrong: ${error.message}`;
  }
}
