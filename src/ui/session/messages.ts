import type { CommandError } from "@/core/model/session-command";

export function errorMessage(error: CommandError): string {
  switch (error.type) {
    case "page-restricted":
      return "Chrome does not allow recording this page. Open a website and try again.";
    case "session-active":
      return "A session is already being recorded. Stop it before starting another one.";
    case "session-missing":
      return "This session no longer exists.";
    case "session-in-progress":
      return "Stop the session before changing or deleting its evidence.";
    case "step-missing":
      return "This step no longer exists.";
    case "script-missing":
      return "This script no longer exists.";
    case "script-outside-session":
      return "The time must be between the start and the end of the session.";
    case "script-failed":
      return `The script was not recorded: ${error.message}`;
    case "screenshot-missing":
      return "This screenshot no longer exists.";
    case "bug-missing":
      return "This bug no longer exists.";
    case "not-recording":
      return "Nothing is being recorded right now.";
    case "screenshot-failed":
      return "Chrome could not take the screenshot. If the page is showing a message, close it and try again.";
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
