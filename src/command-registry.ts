import type { SessionFlags } from './study-session.ts';

export interface AppCommand {
  id: string;
  label: string;
  hint?: string;
  available(flags: SessionFlags): boolean;
  run(): void;
}

export function availableCommands(commands: AppCommand[], flags: SessionFlags): AppCommand[] {
  return commands.filter((command) => command.available(flags));
}

export function commandById(commands: AppCommand[], id: string): AppCommand | undefined {
  return commands.find((command) => command.id === id);
}

export function runCommand(commands: AppCommand[], flags: SessionFlags, id: string): boolean {
  const command = commandById(commands, id);
  if (!command || !command.available(flags)) return false;
  command.run();
  return true;
}
