let ready = false;

export function migrationReady(): boolean {
  return ready;
}

export function markMigrationReady(): void {
  ready = true;
}
