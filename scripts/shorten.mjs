/**
 * Writes a drawing with the steps between its points instead of their positions, to a tenth of a unit.
 * That is finer than any screen and about a third shorter. Each step starts from the rounded point
 * before it, so nothing drifts.
 */
export function shorten(d) {
  const tenth = (v) => Math.round(v * 10)
  let x = 0,
    y = 0,
    startX = 0,
    startY = 0,
    last = '',
    out = ''
  const write = (command, steps) => {
    let text = command === last ? '' : command
    steps.forEach((step, i) => {
      const number = String(step / 10).replace(/^(-?)0\./, '$1.')
      text += (i || !text) && step >= 0 ? ' ' + number : number
    })
    // A line may follow a move without its letter, but a second move may not.
    last = command === 'm' ? 'l' : command
    out += text
  }
  for (const [, command, rest] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const v = (rest.match(/-?\d*\.?\d+/g) ?? []).map(tenth)
    if (command === 'Z') {
      out += 'z'
      ;[x, y, last] = [startX, startY, '']
    } else if (command === 'H') {
      for (const to of v) (write('h', [to - x]), (x = to))
    } else if (command === 'V') {
      for (const to of v) (write('v', [to - y]), (y = to))
    } else if ('MLQC'.includes(command)) {
      const size = { M: 2, L: 2, Q: 4, C: 6 }[command]
      for (let i = 0; i < v.length; i += size) {
        const points = v.slice(i, i + size)
        write(
          command === 'M' && i ? 'l' : command.toLowerCase(),
          points.map((to, k) => to - (k % 2 ? y : x)),
        )
        ;[x, y] = points.slice(-2)
        if (command === 'M' && !i) [startX, startY] = [x, y]
      }
    } else return d
  }
  return out
}
