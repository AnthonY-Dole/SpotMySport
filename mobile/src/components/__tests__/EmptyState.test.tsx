import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { EmptyState } from '@/components/EmptyState';
import { ThemeProvider } from '@/theme/ThemeProvider';

async function renderWithTheme(ui: ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

test('renders title and message and calls onAction when the action is pressed', async () => {
  const onAction = jest.fn();
  await renderWithTheme(
    <EmptyState
      title="Aucun équipement trouvé"
      message="Essayez d'élargir vos filtres."
      actionLabel="Effacer les filtres"
      onAction={onAction}
    />,
  );

  expect(screen.getByText('Aucun équipement trouvé')).toBeTruthy();
  expect(screen.getByText("Essayez d'élargir vos filtres.")).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'Effacer les filtres' }));
  expect(onAction).toHaveBeenCalledTimes(1);
});
