let pendingFiles: File[] = [];

export function setPendingTeamTrialsFiles(files: FileList | readonly File[]): void {
  pendingFiles = Array.from(files);
}

export function peekPendingTeamTrialsFiles(): readonly File[] {
  return pendingFiles;
}

export function consumePendingTeamTrialsFiles(): File[] {
  const files = pendingFiles;
  pendingFiles = [];
  return files;
}
