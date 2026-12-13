import { $state } from '@re-runes/react';

export const appState = $state({
  title: 'hello',
  clicks: 0,
});

const BtnA = ({ label }: { label: string }) => <span data-testid="ui-btn">A:{label}</span>;
const BtnB = ({ label }: { label: string }) => <span data-testid="ui-btn">B:{label}</span>;

export const uiState = $state({
  Button: BtnA,
});

export function swapButton() {
  uiState.Button = uiState.Button === BtnA ? BtnB : BtnA;
}
