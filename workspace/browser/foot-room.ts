// The room a box docked over the foot of the page takes, whatever height it has, kept clear when something under it is
// brought into view, such as what the keyboard moves to. In the box itself nothing needs bringing into view.
export function footRoom(main: HTMLElement, box: HTMLElement) {
  new ResizeObserver(() => {
    const room = box.offsetHeight ? box.offsetHeight + 'px' : ''
    main.style.scrollPaddingBottom = room
    box.style.setProperty('--foot-room', room || '0px')
  }).observe(box)
}
