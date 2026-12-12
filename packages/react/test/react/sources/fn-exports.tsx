import { direct, hookCalled, hookProperty, objectInline, objectVariable } from './fn-exports.rune';

export const ObjectInline = () => <p data-testid="x">{objectInline.get().sessions[0]!.messages.length}</p>;
export const ObjectVariable = () => {
  const sessions = objectVariable.get().sessions;
  return <p data-testid="x">{sessions[0]!.messages.length}</p>;
};
export const Direct = () => {
  const sessions = direct.sessions;
  return <p data-testid="x">{sessions[0]!.messages.length}</p>;
};
export const HookCalled = () => <p data-testid="x">{hookCalled().sessions[0]!.messages.length}</p>;
export const HookProperty = () => (
  <p data-testid="x">{hookProperty.getState().sessions[0]!.messages.length}</p>
);
