export function preventTextSelection(): void {
  document.body.style.userSelect = 'none';
  document.body.style.webkitUserSelect = 'none';
}

export function restoreTextSelection(): void {
  document.body.style.userSelect = '';
  document.body.style.webkitUserSelect = '';
}
