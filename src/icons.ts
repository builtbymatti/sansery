/**
 * Sansery's own marks. Every icon is hairline strokes with one solid piece,
 * and every turn is cut at 45 degrees.
 */
const marks = {
  undo: ['M7 8H13.6L16.5 10.9V15.5', 'M8 4.4V11.6L3 8Z'],
  redo: ['M13 8H6.4L3.5 10.9V15.5', 'M12 4.4V11.6L17 8Z'],
  invert: ['M3.6 3.6H16.4V16.4H3.6Z', 'M3.6 3.6L16.4 16.4H3.6Z'],
  chevron: ['M6.2 8L10 11.8L13.8 8', ''],
  left: ['M7 10H17', 'M8 6.4V13.6L3 10Z'],
  right: ['M13 10H3', 'M12 6.4V13.6L17 10Z'],
  alignLeft: ['M7 7H17M7 13H13', 'M3 3.5H4.7V16.5H3Z'],
  alignCenter: [
    'M3.5 7H16.5M6 13H14',
    'M9.15 2.6H10.85V5H9.15ZM9.15 9H10.85V11H9.15ZM9.15 15H10.85V17.4H9.15Z',
  ],
  alignRight: ['M13 7H3M13 13H7', 'M15.3 3.5H17V16.5H15.3Z'],
  guides: ['M2.5 4.6H17.5M2.5 15.4H17.5', 'M7.6 6.6H12.4V13.4H7.6Z'],
  outline: ['M4.6 15.6V4.4H12.6L15.4 7.2V15.6H11.8V8H8.2V15.6Z', ''],
  points: ['M5 15C5 8.6 8.6 5 15 5', 'M3 13H7V17H3ZM13 3H17V7H13Z'],
  focus: ['', 'M3 3H8L3 8ZM17 3V8L12 3ZM17 17H12L17 12ZM3 17V12L8 17Z'],
  unfocus: ['', 'M8 8H3L8 3ZM12 8V3L17 8ZM12 12H17L12 17ZM8 12V17L3 12Z'],
  search: [
    'M8.6 3.4A5.2 5.2 0 1 1 8.6 13.8A5.2 5.2 0 1 1 8.6 3.4',
    'M11.9 13.3L13.3 11.9L17.3 15.9L15.9 17.3Z',
  ],
  loupe: ['M10 3.4A6.6 6.6 0 1 1 10 16.6A6.6 6.6 0 1 1 10 3.4', 'M10 10V3.4A6.6 6.6 0 0 1 16.6 10Z'],
  shuffle: [
    'M2.8 6H6.4L12.4 14H14M2.8 14H6.4L12.4 6H14',
    'M13.4 2.9V9.1L17.6 6ZM13.4 10.9V17.1L17.6 14Z',
  ],
  reset: ['M7 6H13L16.2 9.2V13.2L13.4 16H6.6L3.8 13.2V11', 'M8.4 2.6V9.4L3.8 6Z'],
  grip: ['', 'M5.6 6.6H16L14.4 8.6H4ZM5.6 11.4H16L14.4 13.4H4Z'],
  lock: ['M6.9 9.4V6.2L9 4.1H11L13.1 6.2V9.4', 'M4.6 9.2H15.4V16.6H4.6Z'],
  open: ['M6.9 9.4V6.2L9 4.1H11L13.1 6.2V7M5.2 9.8H14.8V16H5.2Z', ''],
  compare: ['M11.6 5H16.9V15H11.6ZM10 2.6V17.4', 'M3 4.4H8.4V15.6H3Z'],
  copy: ['M12.4 4.9V3.6H3.6V12.4H4.9', 'M7 7H13.8L16.4 9.6V16.4H7Z'],
  rename: ['M13.4 3.6V16.4M11.2 3.6H15.6M11.2 16.4H15.6', 'M2.8 7H9.8V13H2.8Z'],
  fresh: ['M4.6 3.6H12L15.4 7V16.4H4.6Z', 'M9.2 7.8H10.8V10H13V11.6H10.8V13.8H9.2V11.6H7V10H9.2Z'],
  folder: ['M3.6 9V4.2H8L10.2 6.4H16.4V9', 'M3 9H17V14.4L15.4 16H3Z'],
  braces: [
    'M8 3.6H6.6L5.4 4.8V8.6L4 10L5.4 11.4V15.2L6.6 16.4H8M12 3.6H13.4L14.6 4.8V8.6L16 10L14.6 11.4V15.2L13.4 16.4H12',
    'M8.8 8.8H11.2V11.2H8.8Z',
  ],
  keyboard: [
    'M2.6 4.8H17.4V15.2H2.6Z',
    'M4.9 7.1H6.5V8.8H4.9ZM7.8 7.1H9.4V8.8H7.8ZM10.6 7.1H12.2V8.8H10.6ZM13.5 7.1H15.1V8.8H13.5ZM4.9 11.1H6.5V12.8H4.9ZM7.8 11.1H12.2V12.8H7.8ZM13.5 11.1H15.1V12.8H13.5Z',
  ],
  mark: ['', 'M3 3H17V5L6.5 7.4V9.6L17 7.2V17H3V15L13.5 12.6V10.4L3 12.8Z'],
  message: ['M3.6 3.8H16.4V13.2H9.4L6.2 16.4V13.2H3.6Z', 'M6.4 7.4H13.6V9.6H6.4Z'],
  picture: ['M2.6 4.2H17.4V15.8H2.6Z', 'M4.6 13.8V12.6L8.4 8.8L11 11.4L12.4 10L15.4 13V13.8Z'],
  sheet: ['M4.2 3H12.2L15.8 6.6V17H4.2Z', 'M7 8.6H13V10.6H7ZM7 12.2H11V14.2H7Z'],
  link: [
    'M9 5.8L10.8 4H13.6L16 6.4V9.2L14.2 11M11 14.2L9.2 16H6.4L4 13.6V10.8L5.8 9',
    'M6.8 11.8L11.8 6.8L13.2 8.2L8.2 13.2Z',
  ],
  sliders: ['M3 6.2H17M3 13.8H17', 'M5 3.6H8V8.8H5ZM12 11.2H15V16.4H12Z'],
  pin: ['M10 11.6V17.4', 'M6 2.8H14V4.8L12.6 6.2V8.8L15.4 11.6H4.6L7.4 8.8V6.2L6 4.8Z'],
  presets: [
    'M3.6 3.6H8.6V8.6H3.6ZM11.4 3.6H16.4V8.6H11.4ZM3.6 11.4H8.6V16.4H3.6Z',
    'M10.8 10.8H17V17H10.8Z',
  ],
  swap: ['M3 6.4H12M17 13.6H8', 'M11.4 2.8V10L15.9 6.4ZM8.6 10V17.2L4.1 13.6Z'],
  upload: ['M10 6V13.4M4 16.8H16', 'M5.9 7.6H14.1L10 2.8Z'],
  skeleton: ['M5 17V5H11.2L14 7.8V9.2L11.2 12H5M10.8 12L15 16.2V17', 'M3 3H7V7H3Z'],
  curves: ['M10 3.4A6.6 6.6 0 0 1 10 16.6', 'M10 2.8A7.2 7.2 0 0 0 10 17.2V13.4A3.4 3.4 0 0 1 10 6.6Z'],
  ends: ['M3.4 10.4L10.6 3.2', 'M7 17V10.6L13.6 4V17Z'],
  joins: ['M3.6 17V3.6H17M9.6 17V13.2L13.2 9.6H17', 'M8.95 8.95H13.5L8.95 13.5Z'],
  serifs: ['M7.6 13.6V3.6H12.4V13.6', 'M3.2 13H16.8V17H3.2Z'],
  space: ['M3.6 3.4V16.6M16.4 3.4V16.6', 'M9.2 6.6V13.4L5.8 10ZM10.8 6.6V13.4L14.2 10Z'],
  download: ['M10 2.8V10M4 16.8H16', 'M5.9 8.8H14.1L10 13.6Z'],
  plus: ['M10 4V16M4 10H16', ''],
  minus: ['M4 10H16', ''],
  close: ['M5 5L15 15M15 5L5 15', ''],
  check: ['M4 10.4L8 14.4L16 5.6', ''],
} as const
export type Icon = keyof typeof marks
export const icon = (name: Icon, size = 20) => {
  const [lines, solid] = marks[name]
  return `<svg width="${size}" height="${size}" viewBox="0 0 20 20" aria-hidden="true">${lines ? `<path fill="none" stroke="currentColor" stroke-width="1.3" d="${lines}"/>` : ''}${solid ? `<path fill="currentColor" d="${solid}"/>` : ''}</svg>`
}
