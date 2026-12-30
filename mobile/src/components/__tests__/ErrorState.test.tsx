import { fireEvent, render, screen } from '@testing-library/react-native';

import { ErrorState } from '@/components/ErrorState';
import { ThemeProvider } from '@/theme/ThemeProvider';

test('renders the message and calls onRetry from the default retry button', async () => {
  const onRetry = jest.fn();
  await render(
    <ThemeProvider>
      <ErrorState message="Le serveur est injoignable. Réessayez." onRetry={onRetry} />
    </ThemeProvider>,
  );

  expect(screen.getByText('Le serveur est injoignable. Réessayez.')).toBeTruthy();

  await fireEvent.press(screen.getByRole('button', { name: 'Réessayer' }));
  expect(onRetry).toHaveBeenCalledTimes(1);
});
