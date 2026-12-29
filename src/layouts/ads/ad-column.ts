// Veterans fills the full width, so its right ad gets its own column instead of floating over the content.
// app-shell.css keeps the navigation compact beside that column until everything fits.
export function hasAdColumn(routeId: string): boolean {
  return routeId === 'veterans';
}
