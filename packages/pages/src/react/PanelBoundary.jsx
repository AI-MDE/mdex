// One per panel (pages-extensions.md, core 1): a panel that fails while drawing shows its error in its own block, and
// the rest of the page keeps working. Its "Try again" draws it afresh.
import { Component } from 'react';

export class PanelBoundary extends Component {
    state = { error: null };

    static getDerivedStateFromError(error) { return { error }; }

    componentDidCatch(error) { console.error(`[pages] the panel ${this.props.name} failed:`, error); }

    render() {
        if (!this.state.error) return this.props.children;
        return (
            <div className="error panel-failed" role="alert">
                <p>This panel failed: {String(this.state.error?.message ?? this.state.error)}</p>
                <button className="quiet" onClick={() => this.setState({ error: null })}>Try again</button>
            </div>
        );
    }
}
