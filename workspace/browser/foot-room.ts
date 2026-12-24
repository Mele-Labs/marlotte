// The room a box docked over the foot of the page takes, whatever height it has, for theme.css to keep clear when
// something under it is brought into view, such as what the keyboard moves to.
export function footRoom(main: HTMLElement, box: HTMLElement) {
  new ResizeObserver(() => main.style.setProperty('--foot-room', box.offsetHeight + 'px')).observe(box)
}
