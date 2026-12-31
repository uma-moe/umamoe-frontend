import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TeamTrialsOptimizer from './TeamTrialsOptimizer.svelte';

function renderOptimizer() {
  render(TeamTrialsOptimizer, { props: { sharedVeterans: [], onrefreshroster: () => {} } });
}

describe('TeamTrialsOptimizer evaluation controls', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('hides every evaluate control and says evaluation is unavailable by default', () => {
    vi.stubEnv('VITE_TT_EVALUATION', '');

    renderOptimizer();

    expect(screen.queryByRole('button', { name: /^Evaluate/ })).toBeNull();
    expect(screen.queryByLabelText('Simulations')).toBeNull();
    expect(screen.queryByLabelText('Unique styles')).toBeNull();
    expect(screen.getByText('Roster evaluation is not available yet')).toBeTruthy();
  });

  it('shows the evaluate controls when the build enables evaluation', () => {
    vi.stubEnv('VITE_TT_EVALUATION', 'true');

    renderOptimizer();

    expect(screen.getByRole('button', { name: 'Evaluate Roster' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Evaluate Sprint' })).toBeTruthy();
    expect(screen.getByLabelText('Unique styles')).toBeTruthy();
    expect(screen.queryByText('Roster evaluation is not available yet')).toBeNull();
  });
});
