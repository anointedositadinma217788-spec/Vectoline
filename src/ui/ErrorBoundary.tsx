import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** short name for the message ("the editor", "the home page") */
  what?: string;
}
interface State {
  error: Error | null;
}

/** Catches a render crash (or a lazy chunk that failed to load after a
 *  redeploy) and offers a reload instead of a blank page. The autosave is
 *  untouched: a reload restores the document. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[vectorline] render crashed:", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const chunk = /dynamically imported module|Loading chunk|import\(\)/i.test(error.message);
    return (
      <div className="vl-crash" role="alert">
        <h1>{chunk ? "A newer version is available" : `Something broke in ${this.props.what ?? "the app"}`}</h1>
        <p>
          {chunk
            ? "Part of the app could not be loaded — reload to pick up the new version."
            : "Your work is autosaved. Reloading brings it back."}
        </p>
        {!chunk && <pre>{error.message}</pre>}
        <button className="vl-btn primary" onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  }
}
